import z from '@deepseek-ai/schemastery';
import { CalibreError } from './calibre-client.mjs';
import { defineTool } from '@deepseek-ai/dsh-tools';
import { applyCard, auditEntries, auditLibrary } from './audit.mjs';
import { applyFixesKind } from './apply-fixes.mjs';
import { API_PREFIX, DELETE_PATH, EDIT_PATH, NAVIGATE_PATH, SESSION_PATH, bookCard, createApiResource, createDeleteHandler, createEditHandler, createNavigateHandler, createSessionHandler, relatedBooks } from './http-api.mjs';
import { createEvidenceReader } from './book-evidence.mjs';
import { createCatalog } from './catalog.mjs';
import { createLibrarySession } from './library-session.mjs';
import { FIELDS, proposeChanges, updateMetadataKind } from './propose-changes.mjs';
import { DECISIONS, decisionsKind, proposeDecisions } from './decisions.mjs';
import { ACTIONS, MAX_SELECTED, PAGE_SIZES, VERDICT_FILTERS, createLibraryView } from './library-view.mjs';
import { DEFAULT_RULE_OPTIONS } from './quality.mjs';
import { createRuntime } from './runtime.mjs';

export const name = 'calibre-content-server';
export const inject = ['tools'];

const level = z.union(['delete', 'fix', 'review', 'off']);
const list = (key) => z.array(z.string()).default([...DEFAULT_RULE_OPTIONS[key]]);

// Every field is volatile so the settings page can change it while DSH runs.
export const Config = z.object({
  baseUrl: z.string().default('').description('Calibre Content Server base URL').volatile(),
  libraryId: z.string().default('library').description('Calibre library id').volatile(),
  username: z.string().default('').description('Calibre account; empty for an anonymous server').volatile(),
  passwordRef: z.string().role('credential-ref').default('CALIBRE_PASSWORD').description('Credential name holding the account password').volatile(),
  allowPlainBasic: z.boolean().default(false).description('Allow HTTP Basic login over plain HTTP to a non-loopback server').volatile(),
  allowWrites: z.boolean().default(false).description('Allow confirmed fix cards to write to Calibre').volatile(),
  allowDeletes: z.boolean().default(false).description('Allow confirmed decision cards to move books to Calibre\'s trash').volatile(),
  catalogLookup: z.boolean().default(true).description('Let the agent look books up on Douban (sends title, author or ISBN to douban.com)').volatile(),
  rules: z.object({
    levels: z.dict(level).default({}),
    languages: list('languages'),
    spamKeywords: list('spamKeywords'),
    spamNames: list('spamNames'),
    badPublishers: list('badPublishers'),
    sourceSiteTags: list('sourceSiteTags'),
    adultTags: list('adultTags'),
    japanesePublishers: list('japanesePublishers'),
    japaneseAuthors: list('japaneseAuthors'),
  }).default({}).description('Quality rule levels and word lists').volatile(),
});

const CARDS = 'To show books as cards in your answer, write a ```calibre-books fence holding {"ids":[...]}.';
// Repeated in the tools the agent reaches for first, since an audit that finds nothing invites improvising.
const NO_LOCAL = 'Work only through calibre_* tools: never read Calibre or CalibreMate files, databases or caches on this computer, never curl the Calibre server, and never download, unzip or convert book files.';
const NEXT_STEPS = 'Only when the user asks to fill or correct metadata (not to answer a question about the books): calibre_book_evidence (the book file\'s OPF and copyright page), calibre_catalog_lookup (Douban), then calibre_propose_changes for one book; end your answer with the card it returns. For changes to more than two books, put them all in one calibre_propose_decisions call (decision update with changes) so the user gets one card. ' +
  'To recommend deleting, keeping or changing several books (delete-level findings, duplicate groups), use calibre_propose_decisions. When the right action is unclear, ask the user with ask_user_question before proposing.';
const HINTS = {
  not_configured: 'Calibre is not configured. Ask the user to fill in Settings → Calibre 书库.',
  invalid_base_url: 'The configured Calibre address is invalid. Ask the user to fix it in Settings → Calibre 书库.',
  unauthorized: 'Calibre refused the account. Ask the user to check the username and password in Settings → Calibre 书库.',
  missing_password: 'The Calibre password is not stored. Ask the user to enter it in Settings → Calibre 书库.',
  invalid_query: 'Calibre could not parse the search expression. Fix its syntax, for example tags:"科幻" or authors:刘慈欣.',
  no_epub: 'The book has no EPUB file, so there is no copyright page to read. Use calibre_catalog_lookup instead.',
  catalog_disabled: 'Douban lookups are off. The user can turn on "允许查询豆瓣" in Settings → Calibre 书库.',
  blocked: 'Douban refused the request (rate limit or captcha). Try again later; do not scrape Douban another way.',
  insecure_basic: 'Calibre asked for Basic auth over plain HTTP, which would expose the password. Ask the user to use HTTPS, run calibre-server with --auth-mode digest, or turn on "允许明文 HTTP 上的 Basic 登录" in Settings → Calibre 书库.',
};

const readOption = (config, key) => {
  const field = config?.[key];
  return field && typeof field.get === 'function' ? field.get() : field;
};

export function apply(ctx, config = {}) {
  const runtime = createRuntime(ctx, config);
  const view = createLibraryView(runtime);
  const evidence = createEvidenceReader(runtime);
  const catalog = createCatalog(runtime, { enabled: () => readOption(config, 'catalogLookup') !== false });
  const librarySession = createLibrarySession(ctx);
  void runtime.refresh();
  ctx.on('loader/volatile-update', () => { void runtime.refresh(); });
  ctx.effect(() => () => runtime.close(), 'calibre: connection');

  function add(name, description, parameters, execute, { card, timeoutMs } = {}) {
    ctx.tools.register(defineTool({
      name, description, parameters, ...(timeoutMs ? { timeoutMs } : {}),
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
        // The browser card reads this from the result's `meta`.
        ...(card ? { presentationMeta: (_args, value) => { try { return { card, ...JSON.parse(value) }; } catch { return null; } } } : {}),
      },
      async execute(args, exec) {
        try {
          return JSON.stringify(await execute(args, exec));
        } catch (error) {
          if (exec.signal?.aborted) throw error;
          const code = typeof error?.code === 'string' ? error.code : 'unavailable';
          return JSON.stringify({ status: code, ...(HINTS[code] ? { hint: HINTS[code] } : {}) });
        }
      },
    }));
  }

  /** The book open in the panel, with the lists its detail page shows under it. */
  async function openBook(v, signal) {
    const raw = (await runtime.client().books(v.libraryId, [v.bookId], signal))?.[String(v.bookId)];
    if (!raw) return { id: v.bookId, missing: true };
    const rules = runtime.rules();
    const book = bookCard(v.bookId, raw, rules);
    const related = await relatedBooks(runtime, v.libraryId, book, rules, signal);
    const brief = (b) => ({ id: b.id, title: b.title, ...(b.seriesIndex ? { seriesIndex: b.seriesIndex } : {}), ...(b.year ? { year: b.year } : {}) });
    const below = [
      related.series?.length ? { heading: '同丛书', books: related.series.map(brief) } : null,
      related.author?.length ? { heading: `${book.authors[0]}的其他书`, books: related.author.map(brief) } : null,
    ].filter(Boolean);
    return {
      id: book.id, title: book.title, authors: book.authors, ...(book.series ? { series: book.series, seriesIndex: book.seriesIndex } : {}),
      ...(book.publisher ? { publisher: book.publisher } : {}), ...(book.year ? { year: book.year } : {}), verdict: book.verdict,
      ...(below.length ? { shownBelow: below } : {}),
    };
  }

  /** The current page as the panel shows it, with its book ids. */
  async function currentPage(signal) {
    const page = await view.page(signal);
    const v = view.view();
    return {
      status: 'ok', libraryId: v.libraryId, ...(v.vl ? { virtualLibrary: v.vl } : {}), query: v.query, sort: v.sort,
      ...(v.filter ? { verdictFilter: v.filter, ...(page.filterInfo?.limited ? {
        filterScanned: page.filterInfo.scanned, filterOf: page.filterInfo.total,
        filterNote: `Only the first ${page.filterInfo.scanned} of ${page.filterInfo.total} books in this view's order were checked for this verdict, so total and pageCount cover those books only. Say so whenever you report these numbers; calibre_audit_library reads further.`,
      } : {}) } : {}),
      pageNumber: v.pageNumber, pageCount: Math.max(1, Math.ceil(page.total / v.num)), total: page.total, visibleBookIds: page.ids,
      ...(v.selected.length ? { selectedBookIds: v.selected } : {}),
      ...(v.bookId ? { openBookId: v.bookId, openBook: await openBook(v, signal) } : {
        openBookId: null,
        openBookNote: 'No book is open in the panel; it shows the list. If the user says "this book", tell them none is open and ask which one they mean. Do not look for it anywhere else.',
      }), panelOpen: v.panelOpen,
      ...(v.panelOpen ? {} : { panelHint: 'The Calibre 书库 panel is not open in any browser; the view still applies when the user opens it.' }),
    };
  }

  add('calibre_current_page', 'Read what the Calibre 书库 panel shows: library, virtual library, search, sort, verdict filter, page number, total, the book ids on the page, the books the user selected, and the open book with the lists its detail page shows under it (同丛书, the author\'s other books). ' +
    'This is how to see the panel: never take screenshots or use computer-use or browser control to look at it.',
    {}, async (_a, e) => currentPage(e.signal), { card: 'page' });

  add('calibre_get_book', 'Read metadata, description, custom columns and the quality result of one book in the current library by id. `missingFields` lists fields worth completing. ' + NEXT_STEPS + ' ' + CARDS,
    { id: { type: 'integer', required: true } }, async (a, e) => {
      if (!Number.isSafeInteger(a.id) || a.id <= 0) return { status: 'invalid_book' };
      const libraryId = view.view().libraryId;
      const raw = (await runtime.client().books(libraryId, [a.id], e.signal))?.[String(a.id)];
      if (!raw) return { status: 'book_not_found', id: a.id };
      const rules = runtime.rules();
      const { customColumns } = await view.meta(libraryId, e.signal);
      const { commentsHtml, ...book } = bookCard(a.id, raw, rules, { detail: true, customColumns });
      return { status: 'ok', libraryId, ruleVersion: rules.version, book, ...(book.missingFields?.length ? { nextSteps: NEXT_STEPS } : {}) };
    }, { card: 'book' });

  add('calibre_search', 'Look books up without changing the Calibre 书库 panel. query is a Calibre search expression, e.g. 环球科学, authors:"=刘慈欣", tags:"=科幻", series:"=三体", or 环球科学 and not title:"《环球科学》"; ' +
    'optional vl (a virtual library), sort (field.asc or field.desc, default timestamp.desc), offset, and num (default 20, at most 100). Returns the total and the books from offset with id, title, authors, series, year, publisher, verdict and score. ' +
    'Use it to find, check or count books while you work; change the panel with calibre_navigate only to show the user a final result. To find books by verdict across the library, use calibre_audit_library. ' + CARDS,
    { query: { type: 'string', required: true }, vl: { type: 'string' }, sort: { type: 'string' }, offset: { type: 'integer' }, num: { type: 'integer' } },
    async (a, e) => {
      const libraryId = view.view().libraryId;
      const num = Math.min(Math.max(a.num ?? 20, 1), 100);
      const offset = Math.min(Math.max(a.offset ?? 0, 0), 1_000_000);
      const [field, order = 'desc'] = String(a.sort || 'timestamp.desc').split('.');
      const { sorts, virtualLibraries } = await view.meta(libraryId, e.signal);
      if (!sorts.some(o => o.field === field) || !['asc', 'desc'].includes(order)) return { status: 'unsupported_sort', sorts: sorts.map(o => o.field) };
      if (a.vl && !virtualLibraries.includes(a.vl)) return { status: 'unknown_virtual_library', virtualLibraries };
      let found;
      try {
        found = await runtime.client().search(libraryId, { query: a.query ?? '', offset, num, sort: field, sortOrder: order, vl: a.vl ?? '', signal: e.signal });
      } catch (error) {
        if (error instanceof CalibreError && error.status === 500) return { status: 'invalid_query', query: a.query };
        throw error;
      }
      const rules = runtime.rules();
      const raw = found.ids.length ? await runtime.client().books(libraryId, found.ids, e.signal) : {};
      const books = found.ids.map(id => {
        const book = raw?.[String(id)] ? bookCard(id, raw[String(id)], rules) : null;
        return book ? { id, title: book.title, authors: book.authors, ...(book.series ? { series: book.series, seriesIndex: book.seriesIndex } : {}),
          ...(book.year ? { year: book.year } : {}), ...(book.publisher ? { publisher: book.publisher } : {}), verdict: book.verdict, score: book.score } : { id, missing: true };
      });
      return {
        status: 'ok', libraryId, query: a.query ?? '', ...(a.vl ? { virtualLibrary: a.vl } : {}), sort: `${field}.${order}`, total: found.total, offset, books,
        ...(offset + books.length < found.total ? { nextOffset: offset + books.length } : {}),
        note: 'The panel did not change.',
      };
    }, { card: 'search' });

  add('calibre_navigate', 'Change what the Calibre 书库 panel shows; use it to show the user a result, and calibre_search to look things up. Actions: search (value: a Calibre search expression, empty for all books), next, previous, page (value: page number), ' +
    'sort (value: field.asc or field.desc for a sortable Calibre field, e.g. timestamp.desc, sort.asc, author_sort.asc, pubdate.desc, rating.desc), size (value: ' + PAGE_SIZES.join(', ') + ' books per page), ' +
    'vl (value: a virtual library name, empty for the whole library), filter (value: ' + VERDICT_FILTERS.filter(Boolean).join(', ') + ', or empty; shows only books with that quality verdict), ' +
    'select (value: "set:1,2", "add:3", "remove:2" or "clear"; at most ' + MAX_SELECTED + ' books), detail (value: a book id to open), list (close the open book), back, library (value: a library id), refresh. Returns the new page.',
    { action: { type: 'string', required: true }, value: { type: 'string' } }, async (a, e) => {
      if (!ACTIONS.includes(a.action)) return { status: 'unsupported_action', actions: ACTIONS };
      const result = await view.navigate(a.action, a.value, { signal: e.signal });
      return result.status === 'ok' ? await currentPage(e.signal) : result;
    }, { card: 'page' });

  add('calibre_quality_rules', 'List the effective book-quality rules (CalibreMate defaults plus the user\'s settings): levels, allowed languages, word lists, and the 0-100 score.',
    {}, async () => runtime.rules().catalog(), { card: 'rules' });

  add('calibre_audit_page', 'Audit books in the Calibre 书库 panel with the effective quality rules: the current page by default, the books the user selected with selected: true, or the given ids from the page or the selection. Returns verdicts, findings, scores, proposed values for fix-level findings, and for books without findings the fields still missing; it never changes the library. ' + NO_LOCAL + ' ' + CARDS,
    { ids: { type: 'array', items: { type: 'integer' } }, selected: { type: 'boolean' } }, async (a, e) => {
      if (a.ids !== undefined && (a.ids.length > 200 || !a.ids.every(id => Number.isSafeInteger(id) && id > 0))) return { status: 'invalid_ids' };
      const page = await view.page(e.signal);
      const v = view.view();
      if (a.selected && v.selected.length === 0) return { status: 'nothing_selected' };
      const onPage = [...new Set([...page.ids, ...(v.bookId ? [v.bookId] : []), ...v.selected])];
      const wanted = a.ids?.length ? [...new Set(a.ids)] : a.selected ? v.selected : page.ids;
      if (wanted.some(id => !onPage.includes(id))) return { status: 'book_not_on_page', visibleBookIds: page.ids, selectedBookIds: v.selected };
      const missing = wanted.filter(id => !page.raw?.[String(id)]);
      const extra = missing.length ? await runtime.client().books(v.libraryId, missing, e.signal) : {};
      const rules = runtime.rules();
      const result = auditEntries(rules, wanted.map(id => ({ id, raw: page.raw?.[String(id)] ?? extra?.[String(id)] ?? null })));
      return {
        status: 'audited', ruleVersion: rules.version, libraryId: v.libraryId,
        page: { pageNumber: v.pageNumber, ...(v.query ? { query: v.query } : {}), ...(v.vl ? { virtualLibrary: v.vl } : {}),
          ...(v.bookId ? { openBookId: v.bookId } : {}), ...(a.selected ? { scope: 'selected' } : {}) },
        counts: result.counts, books: result.flagged, okBookIds: result.okBookIds,
        ...(result.incomplete.length ? { incomplete: result.incomplete.slice(0, 50) } : {}),
        ...(result.unreadableBookIds.length ? { unreadableBookIds: result.unreadableBookIds } : {}),
        notEvaluated: ['duplicate'], ...writePlan(v.libraryId, result.flagged),
        ...(result.flagged.length || result.incomplete.length ? { nextSteps: NEXT_STEPS } : {}),
      };
    }, { card: 'audit' });

  add('calibre_audit_library', 'Audit the whole Calibre library, or the books matching a Calibre search expression, with the effective quality rules, including duplicate detection across the books read. Returns totals, counts per verdict and rule, the worst books, duplicate groups, and book ids per verdict and per rule (idsByRule, e.g. idsByRule.periodical lists the magazine issues): use these instead of guessing title searches. Reads at most limit books (default 2000, at most 20000). ' + CARDS,
    { query: { type: 'string' }, limit: { type: 'integer' }, top: { type: 'integer' } }, async (a, e) => {
      const limit = Math.min(Math.max(a.limit ?? 2000, 1), 20000);
      const libraryId = view.view().libraryId;
      const rules = runtime.rules();
      const result = await auditLibrary(runtime.client(), rules, { libraryId, query: (a.query ?? '').slice(0, 1024), limit, top: a.top ?? 20, signal: e.signal });
      const { flagged, ...summary } = result;
      return { status: 'audited', ruleVersion: rules.version, ...summary, ...writePlan(libraryId, flagged) };
    }, { card: 'library', timeoutMs: 10 * 60 * 1000 });

  add('calibre_book_evidence', 'Read evidence from one book\'s own EPUB file in Calibre: its OPF metadata (title, creators, publisher, date, language, ISBN, series) and its copyright page (版权页: 书名, 著者, 译者, 出版发行, ISBN, 版次, 印次, 定价, CIP) with the page text. The Host fetches and parses the file in memory; nothing is saved. Trust the copyright page and OPF over catalogs and over the current metadata. ' + NO_LOCAL,
    { id: { type: 'integer', required: true } }, async (a, e) => evidence.read(view.view().libraryId, a.id, e.signal), { card: 'evidence', timeoutMs: 120000 });

  add('calibre_catalog_lookup', 'Look a book up in the Douban catalog: by isbn, by query (title and author), or by id (a Calibre book id; uses its ISBN, else its title and first author). Returns up to 5 candidates with title, authors, translators, publisher, date, ISBN, series, pages, summary and a match note against the Calibre book. A candidate counts only when its title and author clearly match. ' + NO_LOCAL,
    { id: { type: 'integer' }, isbn: { type: 'string' }, query: { type: 'string' } }, async (a, e) => catalog.lookup({ libraryId: view.view().libraryId, ...a }, e.signal), { card: 'catalog', timeoutMs: 60000 });

  add('calibre_propose_changes', 'Stage metadata changes to one book for the user to confirm. Fields: ' + FIELDS.join(', ') + '. Values: strings for title, isbn, publisher, series, comments (plain text, blank lines between paragraphs); string arrays for authors, tags, languages (ISO 639 codes like zho, eng); pubdate as YYYY, YYYY-MM (for 2008年1月) or YYYY-MM-DD; seriesIndex as a positive number. Each change needs evidence (copyrightPage, opf, catalog:<candidate id>, rules, or current to normalize the existing value) and a short reason; web search results are not evidence. Never invent values. An isbn of "" clears an ISBN field that holds something other than an ISBN (a shop or channel code), with evidence rules. Nothing is written: end your final answer with the returned block copied exactly; it shows a card where the user ticks fields and applies them. For more than two books in one answer, use calibre_propose_decisions instead: one card for all of them.',
    { id: { type: 'integer', required: true }, summary: { type: 'string' },
      changes: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
        field: { type: 'string', required: true }, value: { type: 'json', required: true }, evidence: { type: 'string', required: true }, reason: { type: 'string' } } } } },
    async (a, e) => {
      const libraryId = view.view().libraryId;
      const result = await proposeChanges({ client: runtime.client(), libraryId, bookId: a.id, changes: a.changes, summary: a.summary, signal: e.signal });
      if (!result.card) return result;
      return {
        status: 'staged', bookId: a.id, changes: result.changes.map(({ field, from, to, selected }) => ({ field, from, to, preselected: selected })),
        ...(runtime.allowWrites() ? {} : { writes: 'disabled', writesHint: 'Writing is off; the user must turn on "允许写回 Calibre" in Settings → Calibre 书库 before the card can apply.' }),
        note: 'Nothing was written. End your final answer with this block copied exactly; do not describe the changes as applied or repeat them as a table.',
        block: '```action-card\n' + JSON.stringify(result.card) + '\n```',
      };
    }, { card: 'proposal' });

  add('calibre_propose_decisions', 'Recommend what to do with up to 50 books, for the user to decide in a card: decision delete (moves the book to Calibre\'s trash), update (with changes, as in calibre_propose_changes) or keep, each with a short reason and evidence (audit, rules, copyrightPage, catalog:<id>, duplicate). Give books of one duplicate group the same group label, e.g. "dup-1", and keep at least one copy per group. ' +
    'Recommend delete only for clear cases (spam shells, unusable junk, redundant duplicate copies, books outside the library\'s allowed languages when the user wants them gone); prefer keep when unsure, or ask the user with ask_user_question. A placeholder author or publisher (未知, Unknown, admin, calibre) on a real book is a metadata gap, not a reason to delete: recommend update with evidence, or keep. Rule-based fixes from the audit can go in as update items (evidence rules), so the user gets one card. Nothing is done: end your final answer with the returned block copied exactly; the chat shows only the first card of an answer. The user changes any choice and confirms deletions in the card.',
    { summary: { type: 'string' },
      items: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
        id: { type: 'integer', required: true }, decision: { type: 'string', required: true }, reason: { type: 'string', required: true },
        evidence: { type: 'string' }, group: { type: 'string' },
        changes: { type: 'array', items: { type: 'object', additionalProperties: false, properties: {
          field: { type: 'string', required: true }, value: { type: 'json', required: true }, evidence: { type: 'string', required: true }, reason: { type: 'string' } } } } } } } },
    async (a, e) => {
      const libraryId = view.view().libraryId;
      const result = await proposeDecisions({ client: runtime.client(), libraryId, items: a.items, summary: a.summary, signal: e.signal });
      if (!result.card) return result;
      const counts = Object.fromEntries(DECISIONS.map(d => [d, result.items.filter(i => i.decision === d).length]));
      const off = [];
      if (counts.delete && !runtime.allowDeletes()) off.push('Deleting is off; the user must turn on "允许删除书籍" in Settings → Calibre 书库 before deletions can run.');
      if (counts.update && !runtime.allowWrites()) off.push('Writing is off; the user must turn on "允许写回 Calibre" in Settings → Calibre 书库 before updates can run.');
      return {
        status: 'staged', counts, ...(off.length ? { settingsHint: off } : {}),
        note: 'Nothing was done. End your final answer with this block copied exactly; the user decides each book in the card. Do not describe anything as deleted or changed, and do not repeat the card\'s rows as a table.',
        block: '```action-card\n' + JSON.stringify(result.card) + '\n```',
      };
    }, { card: 'decisions' });

  /** How the user can apply fixes: a confirmation card while writes are on. */
  function writePlan(libraryId, flagged) {
    const fixable = flagged.filter(book => book.proposedFix).length;
    if (fixable === 0) return { note: 'Read-only audit; nothing was written to Calibre.' };
    if (!runtime.allowWrites()) {
      return { note: 'Read-only audit; nothing was written to Calibre.', writes: 'disabled',
        writesHint: 'Applying proposed fixes is off. The user can turn on "允许写回 Calibre" in Settings → Calibre 书库.' };
    }
    return { note: 'Nothing was written to Calibre.', applyCard: applyCard(libraryId, flagged) };
  }

  // Same-origin API for the browser half; the web server admits authenticated pages only.
  ctx.inject(['webServer'], (web) => {
    const server = web.webServer ?? web.reflect.get('webServer');
    web.effect(() => server.register({ kind: 'prefix', path: API_PREFIX, resource: createApiResource(runtime, view) }), 'calibre: api route');
    web.effect(() => server.register({ kind: 'exact', path: NAVIGATE_PATH, handler: createNavigateHandler(view) }), 'calibre: navigate route');
    web.effect(() => server.register({ kind: 'exact', path: EDIT_PATH, handler: createEditHandler(runtime, view) }), 'calibre: edit route');
    web.effect(() => server.register({ kind: 'exact', path: DELETE_PATH, handler: createDeleteHandler(runtime, view) }), 'calibre: delete route');
    web.effect(() => server.register({ kind: 'exact', path: SESSION_PATH, handler: createSessionHandler(librarySession) }), 'calibre: session route');
  });

  // Confirmed fix cards are the plugin's only write path.
  ctx.inject(['actionCards'], (cards) => {
    cards.effect(() => cards.actionCards.register(applyFixesKind({ runtime, actionCards: cards.actionCards, onWritten: () => view.invalidate() })), 'calibre: fix cards');
    cards.effect(() => cards.actionCards.register(updateMetadataKind({ runtime, actionCards: cards.actionCards, onWritten: () => view.invalidate() })), 'calibre: metadata cards');
    cards.effect(() => cards.actionCards.register(decisionsKind({ runtime, actionCards: cards.actionCards, onWritten: () => view.invalidate() })), 'calibre: decision cards');
  });
}
