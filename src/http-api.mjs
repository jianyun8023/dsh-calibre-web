// Same-origin JSON API for the plugin's browser half (library panel, cards,
// settings), mounted on the DSH web server under API_PREFIX. The server admits
// only authenticated pages and every DSH carrier (Desktop, LAN, mobile
// gateways) forwards these routes; the handlers further admit only the owner.
// Reads are GET. Two JSON POST routes change state: `navigate` changes the
// library view, and `edit` saves metadata the owner edited while writes are on.
import { bookSummary } from './audit.mjs';
import { bookFromCalibre } from './quality.mjs';
import { PAGE_SIZES, VERDICT_FILTERS } from './library-view.mjs';
import { saveBook } from './edit-book.mjs';

export const API_PREFIX = '/plugins/dsh-calibre-web/api';
export const NAVIGATE_PATH = API_PREFIX + '/navigate';
export const EDIT_PATH = API_PREFIX + '/edit';
export const SESSION_PATH = API_PREFIX + '/session';
export const DELETE_PATH = API_PREFIX + '/delete';
const LIBRARY = /^[\w.-]{1,80}$/;
// Cover widths the client may ask for; heights keep the 2:3 cover shape. A
// short list bounds how many resized copies Calibre keeps per cover.
export const THUMB_WIDTHS = [160, 320, 480, 640];
const THUMB_ALIASES = { small: 160, large: 480 };
const SUGGEST_FIELDS = [['authors', '作者'], ['tags', '标签'], ['series', '丛书'], ['publisher', '出版方']];
const NAMES_MS = 10 * 60 * 1000;
const RELATED = 12;

const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const json = (status, value) => new Response(JSON.stringify(value), { status, headers: HEADERS });

const ids = (text) => {
  const list = (text ?? '').split(',').filter(Boolean).map(Number);
  return list.length > 0 && list.length <= 200 && list.every(n => Number.isSafeInteger(n) && n > 0) ? [...new Set(list)] : null;
};

const STATUS = { not_configured: 409, invalid_base_url: 409, invalid_query: 400, unauthorized: 502, missing_password: 502, insecure_basic: 502 };
const failure = (error) => json(STATUS[error?.code] ?? 502, { error: error?.code ?? 'unreachable' });
const isOwner = (peer) => peer?.principal?.kind === 'owner';
const quote = (value) => '"=' + String(value).replace(/["\\]/g, '\\$&') + '"';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** Calibre comments are HTML from the library; the browser receives plain text only. */
export function plainText(html, max = 20000) {
  if (typeof html !== 'string' || !html) return '';
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') {
        const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isSafeInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}

const shortValue = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (Array.isArray(value)) return value.slice(0, 50).map(v => String(v).slice(0, 200));
  if (typeof value === 'string') return value.slice(0, 2000);
  return typeof value === 'number' || typeof value === 'boolean' ? value : String(value).slice(0, 200);
};

/** Browser-facing record of one book: display fields plus its quality result. */
export function bookCard(id, raw, rules, { detail = false, customColumns = [] } = {}) {
  const book = bookFromCalibre(id, raw);
  const result = rules.evaluate(book);
  const card = {
    ...bookSummary(book, result, rules.suggestedFix(book)),
    publisher: book.publisher ?? '',
    year: book.pubdate ? book.pubdate.getFullYear() : null,
    tags: book.tags.slice(0, 20),
    languages: book.languages.slice(0, 5),
    formats: book.formats.slice(0, 10).map(f => f.toUpperCase()),
    isbn: book.isbn ?? '',
    series: typeof raw?.series === 'string' ? raw.series.slice(0, 200) : '',
    seriesIndex: Number.isFinite(raw?.series_index) ? raw.series_index : null,
    rating: Number.isFinite(raw?.rating) ? raw.rating : null,
    hasCover: book.hasCover,
  };
  if (!detail) return card;
  const formatInfo = raw?.format_metadata && typeof raw.format_metadata === 'object' ? raw.format_metadata : {};
  const custom = raw?.user_metadata && typeof raw.user_metadata === 'object' ? raw.user_metadata : {};
  return {
    ...card,
    authors: book.authors.slice(0, 50).map(a => a.slice(0, 200)),
    tags: book.tags.slice(0, 200),
    languages: book.languages.slice(0, 20),
    comments: plainText(raw?.comments),
    commentsHtml: typeof raw?.comments === 'string' && /<(?!\/?(p|br)\b)[a-z]/i.test(raw.comments),
    points: result.points,
    pubdate: book.pubdate ? book.pubdate.toISOString().slice(0, 10) : null,
    timestamp: typeof raw?.timestamp === 'string' ? raw.timestamp : null,
    lastModified: typeof raw?.last_modified === 'string' ? raw.last_modified : null,
    pages: Number.isSafeInteger(raw?.pages) && raw.pages > 0 ? raw.pages : null,
    identifiers: raw?.identifiers && typeof raw.identifiers === 'object'
      ? Object.fromEntries(Object.entries(raw.identifiers).slice(0, 30).map(([k, v]) => [String(k).slice(0, 40), String(v).slice(0, 300)])) : {},
    formatSizes: Object.fromEntries(Object.entries(formatInfo).slice(0, 10).map(([f, m]) => [f.toUpperCase(), Number(m?.size) || null])),
    custom: customColumns.map(c => ({ ...c, value: shortValue(custom[c.key]?.['#value#']) })),
  };
}

/**
 * The books the detail page lists under a book: others in its series, by
 * series index, and other books by its first author, newest first.
 */
export async function relatedBooks(runtime, library, book, rules, signal) {
  const client = runtime.client();
  const searches = [];
  if (book.series) searches.push(['series', client.search(library, { query: `series:${quote(book.series)}`, num: RELATED + 1, sort: 'series_index', sortOrder: 'asc', signal })]);
  if (book.authors?.[0]) searches.push(['author', client.search(library, { query: `authors:${quote(book.authors[0])}`, num: RELATED + 1, sort: 'pubdate', sortOrder: 'desc', signal })]);
  const found = await Promise.all(searches.map(([, p]) => p.catch(() => ({ ids: [] }))));
  const want = [...new Set(found.flatMap(f => f.ids).filter(id => id !== book.id))];
  const raw = want.length ? await client.books(library, want, signal) : {};
  const cards = (list) => list.filter(id => id !== book.id && raw?.[String(id)]).slice(0, RELATED).map(id => bookCard(id, raw[String(id)], rules));
  return Object.fromEntries(searches.map(([kind], i) => [kind, cards(found[i].ids)]));
}

export function createApiResource(runtime, view) {
  const names = new Map();   // `${library}:${field}` -> { at, list: Promise<string[]> }

  async function fieldNames(library, field, signal) {
    const key = `${library}:${field}`;
    const hit = names.get(key);
    if (hit && Date.now() - hit.at < NAMES_MS) return hit.list;
    const list = runtime.client().fieldNames(library, field, signal);
    names.set(key, { at: Date.now(), list });
    list.catch(() => { if (names.get(key)?.list === list) names.delete(key); });
    return list;
  }

  /** The current page for the library panel, in one response. */
  async function pageData(signal) {
    const rules = runtime.rules();
    const current = view.view();
    const [meta, { total, ids: pageIds, raw, filterInfo }] = await Promise.all([view.meta(current.libraryId, signal), view.page(signal)]);
    const books = pageIds.map(id => raw?.[String(id)] ? bookCard(id, raw[String(id)], rules) : { id, missing: true });
    const counts = { delete: 0, fix: 0, review: 0, ok: 0 };
    for (const book of books) if (book.verdict) counts[book.verdict]++;
    let detail = null;
    if (current.bookId) {
      const hit = (await runtime.client().books(current.libraryId, [current.bookId], signal))?.[String(current.bookId)];
      detail = hit ? bookCard(current.bookId, hit, rules, { detail: true, customColumns: meta.customColumns }) : { id: current.bookId, missing: true };
      if (hit) detail.related = await relatedBooks(runtime, current.libraryId, detail, rules, signal);
    }
    return {
      status: 'ok', view: current, total, ruleVersion: rules.version, counts, books, detail, filterInfo,
      fixable: books.filter(book => book.proposedFix).length,
      calibreUrl: runtime.client().base.href,
      allowWrites: runtime.allowWrites(), allowDeletes: runtime.allowDeletes(),
      sorts: meta.sorts, virtualLibraries: meta.virtualLibraries, categories: meta.categories,
      customColumns: meta.customColumns, pageSizes: PAGE_SIZES, filters: VERDICT_FILTERS,
    };
  }

  return async function resource(request, peer) {
    if (!isOwner(peer)) return json(403, { error: 'owner_only' });
    const url = new URL(request.url, 'http://placeholder');
    if (!url.pathname.startsWith(API_PREFIX + '/')) return json(404, { error: 'not_found' });
    const route = url.pathname.slice(API_PREFIX.length + 1).split('/');
    const q = url.searchParams;
    const signal = request.signal;
    try {
      if (route[0] === 'status' && route.length === 1) return json(200, runtime.status());
      if (route[0] === 'rules' && route.length === 1) return json(200, runtime.rules().catalog());
      if (route[0] === 'libraries' && route.length === 1) {
        const info = await runtime.client().libraryInfo(signal);
        return json(200, { ok: true, ...info, status: runtime.status() });
      }
      if (route[0] === 'view' && route.length === 1) {
        view.seen();
        return json(200, { status: 'ok', view: view.view(), configured: runtime.status().configured });
      }
      if (route[0] === 'page' && route.length === 1) {
        view.seen();
        return json(200, await pageData(signal));
      }
      if (route[0] === 'category' && route.length === 1) {
        const library = view.view().libraryId;
        const key = q.get('key') ?? '';
        const { categories } = await view.meta(library, signal);
        const category = categories.find(c => c.key === key);
        if (!category) return json(404, { error: 'category_not_found' });
        const offset = Math.max(0, Number(q.get('offset')) || 0);
        const num = Math.min(Math.max(Number(q.get('num')) || 100, 1), 200);
        const sort = q.get('sort') === 'name' ? 'name' : 'popularity';
        const page = await runtime.client().category(library, key, { offset, num, sort, sortOrder: sort === 'name' ? 'asc' : 'desc', signal });
        return json(200, { key, field: category.field, name: category.name, offset, total: page.total,
          items: page.items.map(i => ({ ...i, name: i.name.slice(0, 300) })) });
      }
      if (route[0] === 'suggest' && route.length === 1) {
        const text = (q.get('q') ?? '').trim().toLowerCase().slice(0, 100);
        if (!text) return json(200, { groups: [] });
        const library = view.view().libraryId;
        const groups = await Promise.all(SUGGEST_FIELDS.map(async ([field, label]) => {
          const list = await fieldNames(library, field, signal).catch(() => []);
          const starts = [], contains = [];
          for (const name of list) {
            const lower = name.toLowerCase();
            if (lower.startsWith(text)) starts.push(name); else if (lower.includes(text)) contains.push(name);
            if (starts.length >= 6) break;
          }
          return { field, label, items: [...starts, ...contains].slice(0, 6).map(n => n.slice(0, 200)) };
        }));
        return json(200, { groups: groups.filter(g => g.items.length) });
      }
      if (route[0] === 'books' && route.length === 1) {
        const library = q.get('library') || view.view().libraryId;
        const wanted = ids(q.get('ids'));
        if (!LIBRARY.test(library) || !wanted) return json(400, { error: 'invalid_request' });
        const raw = await runtime.client().books(library, wanted, signal);
        const rules = runtime.rules();
        return json(200, { libraryId: library, ruleVersion: rules.version,
          books: wanted.map(id => raw?.[String(id)] ? bookCard(id, raw[String(id)], rules) : { id, missing: true }) });
      }
      if (route[0] === 'thumb' && route.length === 3) {
        const [, library, idText] = route;
        const id = Number(idText);
        const width = q.has('w') ? Number(q.get('w')) : THUMB_ALIASES[q.get('size') ?? 'small'];
        if (!LIBRARY.test(library) || !Number.isSafeInteger(id) || id <= 0 || !THUMB_WIDTHS.includes(width)) return json(400, { error: 'invalid_request' });
        const size = `${width}x${width * 3 / 2}`;
        const client = runtime.client();
        const upstream = await client.request(new URL(`get/thumb/${id}/${encodeURIComponent(library)}?sz=${size}`, client.base),
          { signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]) });
        const type = upstream.headers.get('content-type') ?? '';
        if (!upstream.ok || !/^image\/(?:jpeg|png|webp|gif)$/.test(type.split(';')[0])) {
          await upstream.body?.cancel();
          return json(404, { error: 'no_cover' });
        }
        const body = await client.readBounded(upstream.body, 3 * 1024 * 1024);
        return new Response(body, { status: 200, headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff' } });
      }
      return json(404, { error: 'not_found' });
    } catch (error) {
      if (signal?.aborted) return json(499, { error: 'aborted' });
      return failure(error);
    }
  };
}

async function readJson(req, limit = 64 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('Payload too large'), { code: 'too_large' });
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

const send = (res, status, value) => res.writeHead(status, HEADERS).end(JSON.stringify(value));

/** Shared checks of the JSON POST routes. */
async function postBody(req, res, peer) {
  if (!isOwner(peer)) { send(res, 403, { error: 'owner_only' }); return null; }
  if (req.method !== 'POST') { send(res, 405, { error: 'method_not_allowed' }); return null; }
  if (!req.headers['content-type']?.startsWith('application/json')) { send(res, 415, { error: 'json_required' }); return null; }
  try { return await readJson(req); } catch { send(res, 400, { error: 'invalid_request' }); return null; }
}

/** POST navigate: `{ action, value?, libraryId? }` changes the library view. */
export function createNavigateHandler(view) {
  return async function handler(req, res, peer) {
    const body = await postBody(req, res, peer);
    if (!body) return;
    try {
      const result = await view.navigate(body.action, body.value, { libraryId: typeof body.libraryId === 'string' ? body.libraryId : undefined });
      return send(res, result.status === 'unsupported_action' ? 400 : 200, result);
    } catch (error) {
      return send(res, STATUS[error?.code] ?? 502, { error: error?.code ?? 'unreachable' });
    }
  };
}

/** POST edit: `{ libraryId, bookId, lastModified, changes }` saves the owner's edits while writes are on. */
export function createEditHandler(runtime, view) {
  return async function handler(req, res, peer) {
    const body = await postBody(req, res, peer);
    if (!body) return;
    if (!runtime.allowWrites()) return send(res, 403, { error: 'writes_disabled' });
    try {
      const { customColumns } = await view.meta(body.libraryId);
      const result = await saveBook({ client: runtime.client(), libraryId: body.libraryId, bookId: body.bookId,
        lastModified: body.lastModified, changes: body.changes, customColumns });
      const rules = runtime.rules();
      if (result.raw) {
        const book = bookCard(body.bookId, result.raw, rules, { detail: true, customColumns });
        if (result.status === 'saved') view.invalidate();
        return send(res, result.status === 'saved' ? 200 : 409, { status: result.status, book, ...(result.fields ? { fields: result.fields } : {}) });
      }
      const code = { forbidden: 403, unauthorized: 502, missing_password: 502, insecure_basic: 502, book_not_found: 404 }[result.status] ?? 400;
      return send(res, code, { error: result.status, ...(result.field ? { field: result.field } : {}) });
    } catch (error) {
      return send(res, STATUS[error?.code] ?? 502, { error: error?.code ?? 'unreachable' });
    }
  };
}

/**
 * POST delete: `{ libraryId, bookId }` moves one book the owner chose on its
 * detail page to Calibre's trash, while deletes are on, and closes it in the view.
 */
export function createDeleteHandler(runtime, view) {
  return async function handler(req, res, peer) {
    const body = await postBody(req, res, peer);
    if (!body) return;
    if (!runtime.allowDeletes()) return send(res, 403, { error: 'deletes_disabled' });
    const { libraryId, bookId } = body;
    if (!LIBRARY.test(libraryId ?? '') || !Number.isSafeInteger(bookId) || bookId <= 0) return send(res, 400, { error: 'invalid_request' });
    try {
      const client = runtime.client();
      const raw = (await client.books(libraryId, [bookId]))?.[String(bookId)];
      if (!raw) return send(res, 404, { error: 'book_not_found' });
      await client.deleteBooks(libraryId, [bookId]);
      if ((await client.books(libraryId, [bookId]))?.[String(bookId)]) return send(res, 502, { error: 'still_present' });
      view.removed(libraryId, bookId);
      return send(res, 200, { status: 'deleted', id: bookId, title: typeof raw.title === 'string' ? raw.title.slice(0, 200) : '' });
    } catch (error) {
      return send(res, error?.code === 'forbidden' ? 403 : STATUS[error?.code] ?? 502, { error: error?.code ?? 'unreachable' });
    }
  };
}

/** GET session: the library Workspace and its saved Session; POST `{ sessionId }` saves it. */
export function createSessionHandler(librarySession) {
  return async function handler(req, res, peer) {
    if (!isOwner(peer)) return send(res, 403, { error: 'owner_only' });
    try {
      if (req.method === 'GET') return send(res, 200, await librarySession.info());
      const body = await postBody(req, res, peer);
      if (!body) return;
      const saved = await librarySession.setSession(body.sessionId ?? null);
      return send(res, saved ? 200 : 400, saved ? { status: 'ok' } : { error: 'invalid_session' });
    } catch (error) {
      return send(res, 500, { error: 'session_unavailable', message: String(error?.message ?? error).slice(0, 200) });
    }
  };
}
