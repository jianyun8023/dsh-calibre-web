// Audits over Calibre metadata: one page, a search, or the whole library.
// Every result is bounded so a tool call never hands the model a library dump.
import { bookFromCalibre, findDuplicates } from './quality.mjs';

export const APPLY_ACTION = 'calibre.apply-fixes';
export const MAX_CARD_BOOKS = 30;
const SEVERITY = { delete: 0, fix: 1, review: 2, ok: 3 };
const short = (value, n) => typeof value === 'string' ? value.slice(0, n) : value;

function trimFix(fix) {
  return Object.fromEntries(Object.entries(fix).map(([key, value]) =>
    [key, Array.isArray(value) ? value.slice(0, 50).map(item => short(item, 120)) : short(value, 300)]));
}

/** Fields a book lacks, read off its score dimensions. */
export function missingFields(book, result) {
  const p = result.points;
  const out = [];
  if (!book.isbn) out.push('isbn');
  if (!book.hasCover) out.push('cover');
  if (p.description < 15) out.push(p.description === 0 ? 'description' : 'description_short');
  if (!book.tags.length) out.push('tags');
  if (!(book.publisher ?? '').trim()) out.push('publisher');
  if (!book.pubdate) out.push('pubdate');
  if (!book.languages.length) out.push('languages');
  if (!book.formats.length) out.push('formats');
  return out;
}

/** The bounded per-book record shared by tool output, cards and the HTTP API. */
export function bookSummary(book, result, fix) {
  const missing = missingFields(book, result);
  return {
    id: book.id,
    title: short(book.title, 200),
    authors: book.authors.slice(0, 3).map(author => short(author, 80)),
    verdict: result.verdict,
    score: result.score,
    grade: result.grade,
    issues: result.issues.map(issue => ({ rule: issue.rule, level: issue.level, detail: short(issue.detail, 120) })),
    ...(missing.length ? { missingFields: missing } : {}),
    ...(fix ? { proposedFix: trimFix(fix) } : {}),
  };
}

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
      if (missing.length) incomplete.push({ id, title: short(book.title, 200), score: result.score, missingFields: missing });
      continue;
    }
    flagged.push(bookSummary(book, result, rules.suggestedFix(book)));
  }
  flagged.sort(bySeverity);
  incomplete.sort((a, b) => a.score - b.score || a.id - b.id);
  return { counts, byRule, flagged, okBookIds, unreadableBookIds, incomplete, averageScore: scored ? Math.round(scoreSum / scored) : null };
}

/**
 * The `action-card` block that lets the user confirm the proposed fixes. The
 * card lists exactly what will be written; applying it recomputes each fix and
 * skips any book whose proposal changed since.
 */
export function applyCard(libraryId, flagged) {
  const books = flagged.filter(book => book.proposedFix).slice(0, MAX_CARD_BOOKS)
    .map(book => ({ id: book.id, title: book.title, changes: book.proposedFix }));
  if (books.length === 0) return null;
  const card = {
    action: APPLY_ACTION,
    title: `应用 ${books.length} 本书的建议修正`,
    brief: '清理书名、去掉推广或来源站标签、清空网址形式的出版社、按书名补丛书和序号。点击后插件会重新核对每本书，只写入卡片里列出的修改。',
    details: { libraryId, books },
  };
  return {
    books: books.length,
    note: 'To let the user apply these fixes, end your final answer with this block copied exactly: do not rebuild or edit it, since an edited card can be refused. The chat shows only the first card of an answer, so one answer carries one card: when you also recommend deletions or other changes, put these fixes into that calibre_propose_decisions call as update items instead (changes with evidence rules) and end with its card only. The card writes nothing until the user clicks. Do not describe the fixes as applied, and do not repeat its rows as a table.',
    block: '```action-card\n' + JSON.stringify(card) + '\n```',
  };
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
