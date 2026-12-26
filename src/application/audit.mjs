// Audits over Calibre metadata: one page, a search, or the whole library.
// Every result is bounded so a tool call never hands the model a library dump.
import { bookSummary, missingFields } from './book-card.mjs';
import { bookFromCalibre, findDuplicates } from '../domain/quality.mjs';

const SEVERITY = { delete: 0, fix: 1, review: 2, ok: 3 };
const bySeverity = (a, b) => SEVERITY[a.verdict] - SEVERITY[b.verdict] || a.score - b.score || a.id - b.id;

/**
 * Evaluate already-read books.
 * @param rules - a rule set from `createRules`.
 * @param entries - `{ id, raw }` pairs; a null `raw` is a book the account cannot read.
 */
export function auditEntries(rules, entries, { now = new Date(), duplicates } = {}) {
  const counts = { delete: 0, fix: 0, review: 0, ok: 0 };
  const byRule = {};
  const flagged = [], okBookIds = [], unreadableBookIds = [], incomplete = [];
  let scoreSum = 0, scored = 0;
  for (const { id, raw } of entries) {
    if (!raw) { unreadableBookIds.push(id); continue; }
    const book = bookFromCalibre(id, raw);
    const result = rules.evaluate(book, { now, duplicate: duplicates?.get(id) });
    counts[result.verdict]++;
    scoreSum += result.score; scored++;
    for (const issue of result.issues) byRule[issue.rule] = (byRule[issue.rule] ?? 0) + 1;
    if (result.verdict === 'ok') {
      okBookIds.push(id);
      const missing = missingFields(book, result);
      if (missing.length) incomplete.push({ id, title: book.title.slice(0, 200), score: result.score, missingFields: missing });
      continue;
    }
    flagged.push(bookSummary(book, result, rules.suggestedFix(book)));
  }
  flagged.sort(bySeverity);
  incomplete.sort((a, b) => a.score - b.score || a.id - b.id);
  return { counts, byRule, flagged, okBookIds, unreadableBookIds, incomplete, averageScore: scored ? Math.round(scoreSum / scored) : null };
}

/**
 * Audit a whole library or one search, reading at most `limit` books in
 * pages of 200 and checking duplicates across what was read.
 */
export async function auditLibrary(client, rules, { libraryId, query = '', limit = 2000, top = 20, signal, now = new Date() }) {
  const pageSize = 200;
  const books = [];
  let total = 0;
  for (let offset = 0; offset < limit; offset += pageSize) {
    signal?.throwIfAborted();
    const page = await client.search(libraryId, { query, offset, num: Math.min(pageSize, limit - offset), signal });
    total = page.total;
    if (page.ids.length === 0) break;
    const raw = await client.books(libraryId, page.ids, signal);
    for (const id of page.ids) books.push({ id, raw: raw?.[String(id)] ?? null });
    if (offset + page.ids.length >= total) break;
  }
  const readable = books.filter(entry => entry.raw).map(entry => bookFromCalibre(entry.id, entry.raw));
  const duplicates = rules.levelOf('duplicate') === 'off' ? null : findDuplicates(readable);
  const result = auditEntries(rules, books, { now, duplicates: duplicates?.evidence });
  const idsByVerdict = { delete: [], fix: [], review: [] };
  const idsByRule = {};
  for (const book of result.flagged) {
    if (idsByVerdict[book.verdict].length < 200) idsByVerdict[book.verdict].push(book.id);
    for (const issue of book.issues) {
      const list = idsByRule[issue.rule] ??= [];
      if (list.length < 200 && !list.includes(book.id)) list.push(book.id);
    }
  }
  return {
    scope: { libraryId, query, total, scanned: books.length, truncated: books.length < total },
    counts: result.counts,
    byRule: result.byRule,
    averageScore: result.averageScore,
    fixable: result.flagged.filter(book => book.proposedFix).length,
    worst: result.flagged.slice(0, Math.max(1, Math.min(top, 100))),
    idsByVerdict,
    idsByRule,
    duplicates: duplicates ? duplicates.groups.slice(0, 20).map(group => ({ kind: group.kind, ids: group.ids.slice(0, 20) })) : [],
    duplicateGroups: duplicates?.groups.length ?? 0,
    ...(result.unreadableBookIds.length ? { unreadableBookIds: result.unreadableBookIds.slice(0, 50) } : {}),
    flagged: result.flagged,
  };
}

export async function auditPage(runtime, view, options, signal) {
  if (options.ids !== undefined && (options.ids.length > 200 || !options.ids.every(id => Number.isSafeInteger(id) && id > 0))) return { status: 'invalid_ids' };
  const page = await view.page(signal);
  const v = view.view();
  if (options.selected && v.selected.length === 0) return { status: 'nothing_selected' };
  const onPage = [...new Set([...page.ids, ...(v.bookId ? [v.bookId] : []), ...v.selected])];
  const wanted = options.ids?.length ? [...new Set(options.ids)] : options.selected ? v.selected : page.ids;
  if (wanted.some(id => !onPage.includes(id))) return { status: 'book_not_on_page', visibleBookIds: page.ids, selectedBookIds: v.selected };
  const missing = wanted.filter(id => !page.raw?.[String(id)]);
  const extra = missing.length ? await runtime.client().books(v.libraryId, missing, signal) : {};
  const rules = runtime.rules();
  const result = auditEntries(rules, wanted.map(id => ({ id, raw: page.raw?.[String(id)] ?? extra?.[String(id)] ?? null })));
  return {
    status: 'audited', ruleVersion: rules.version, libraryId: v.libraryId,
    page: { pageNumber: v.pageNumber, ...(v.query ? { query: v.query } : {}), ...(v.vl ? { virtualLibrary: v.vl } : {}),
      ...(v.bookId ? { openBookId: v.bookId } : {}), ...(options.selected ? { scope: 'selected' } : {}) },
    counts: result.counts, books: result.flagged, okBookIds: result.okBookIds,
    ...(result.incomplete.length ? { incomplete: result.incomplete.slice(0, 50) } : {}),
    ...(result.unreadableBookIds.length ? { unreadableBookIds: result.unreadableBookIds } : {}),
    notEvaluated: ['duplicate'],
  };
}
