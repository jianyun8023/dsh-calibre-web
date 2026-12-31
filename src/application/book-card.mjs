import { bookFromCalibre } from '../domain/quality.mjs';
import { plainText } from '../domain/comments.mjs';
import { isCardFix } from './apply-fixes.mjs';

const short = (value, n) => typeof value === 'string' ? value.slice(0, n) : value;
// Calibre writes 0101-01-01 for an unknown date.
const knownPubdate = (book) => book.pubdate && book.pubdate.getUTCFullYear() >= 1000 ? book.pubdate : null;

/** Fields a book lacks, read off its score dimensions. */
export function missingFields(book, result) {
  const p = result.points;
  const out = [];
  if (!book.isbn) out.push('isbn');
  if (!book.hasCover) out.push('cover');
  if (p.description < 15) out.push(p.description === 0 ? 'description' : 'description_short');
  if (!book.tags.length) out.push('tags');
  if (!(book.publisher ?? '').trim()) out.push('publisher');
  if (!knownPubdate(book)) out.push('pubdate');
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
    // Only a fix the fix card can carry whole: applying it compares the card with the recomputed fix.
    ...(isCardFix(fix) ? { proposedFix: fix } : {}),
  };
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
    year: knownPubdate(book)?.getFullYear() ?? null,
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
    pubdate: knownPubdate(book)?.toISOString().slice(0, 10) ?? null,
    timestamp: typeof raw?.timestamp === 'string' ? raw.timestamp : null,
    lastModified: typeof raw?.last_modified === 'string' ? raw.last_modified : null,
    pages: Number.isSafeInteger(raw?.pages) && raw.pages > 0 ? raw.pages : null,
    identifiers: raw?.identifiers && typeof raw.identifiers === 'object'
      ? Object.fromEntries(Object.entries(raw.identifiers).slice(0, 30).map(([k, v]) => [String(k).slice(0, 40), String(v).slice(0, 300)])) : {},
    formatSizes: Object.fromEntries(Object.entries(formatInfo).slice(0, 10).map(([f, m]) => [f.toUpperCase(), Number(m?.size) || null])),
    custom: customColumns.map(c => ({ ...c, value: shortValue(custom[c.key]?.['#value#']) })),
  };
}
