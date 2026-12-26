// Confirmed rule-based fixes are recomputed before writing and checked afterwards.
import { LIBRARY } from '../shared/library.mjs';
import { bookFromCalibre } from '../domain/quality.mjs';
import { CalibreError } from '../domain/calibre-error.mjs';

export const MAX_CARD_BOOKS = 30;
const canonical = (fix) => JSON.stringify(Object.keys(fix ?? {}).sort().map(key => [key, fix[key]]));
const isString = (value, max) => typeof value === 'string' && value.length <= max;

/**
 * Validate card details; null when anything is out of shape. A book listed
 * twice with the same changes is kept once (models sometimes repeat a row
 * when copying a card); listed twice with different changes, the card is
 * invalid.
 */
export function parseDetails(value) {
  if (!value || typeof value !== 'object' || !LIBRARY.test(value.libraryId ?? '')) return null;
  if (!Array.isArray(value.books) || value.books.length === 0) return null;
  const seen = new Map();
  const books = [];
  for (const book of value.books) {
    if (!book || !Number.isSafeInteger(book.id) || book.id <= 0) return null;
    if (seen.has(book.id)) {
      if (seen.get(book.id) !== canonical(book.changes)) return null;
      continue;
    }
    seen.set(book.id, canonical(book.changes));
    const changes = book.changes;
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return null;
    const keys = Object.keys(changes);
    if (keys.length === 0 || keys.some(key => !['title', 'tags', 'publisher', 'series', 'seriesIndex'].includes(key))) return null;
    if ('series' in changes && (!isString(changes.series, 300) || !changes.series.trim())) return null;
    if ('seriesIndex' in changes && !(Number.isFinite(changes.seriesIndex) && changes.seriesIndex > 0)) return null;
    if ('title' in changes && (!isString(changes.title, 500) || !changes.title.trim())) return null;
    if ('publisher' in changes && !isString(changes.publisher, 300)) return null;
    if ('tags' in changes && (!Array.isArray(changes.tags) || changes.tags.length > 100 || !changes.tags.every(tag => isString(tag, 200)))) return null;
    books.push({ id: book.id, title: isString(book.title, 500) ? book.title : '', changes: { ...changes } });
  }
  return books.length <= MAX_CARD_BOOKS ? { libraryId: value.libraryId, books } : null;
}

const sameSet = (a, b) => a.length === b.length && [...a].sort().join('\u0000') === [...b].sort().join('\u0000');

function confirmed(changes, raw) {
  const book = bookFromCalibre(0, raw ?? {});
  if ('title' in changes && book.title !== changes.title) return false;
  if ('tags' in changes && !sameSet(book.tags, changes.tags)) return false;
  if ('publisher' in changes && (book.publisher ?? '') !== changes.publisher) return false;
  if ('series' in changes && (raw?.series ?? '') !== changes.series) return false;
  if ('seriesIndex' in changes && raw?.series_index !== changes.seriesIndex) return false;
  return true;
}

/**
 * Apply the card's changes.
 * @returns `{ phase, applied, unverified, skipped, error? }`; phase is
 * `applied`, `partial`, or `failed`.
 */
export async function applyFixes({ client, rules, details, signal }) {
  const applied = [], unverified = [], skipped = [];
  let error;
  const current = await client.books(details.libraryId, details.books.map(book => book.id), signal);
  for (const [index, card] of details.books.entries()) {
    const raw = current?.[String(card.id)];
    if (!raw) { skipped.push({ id: card.id, reason: 'missing' }); continue; }
    const fix = rules.suggestedFix(bookFromCalibre(card.id, raw));
    if (canonical(fix) !== canonical(card.changes)) { skipped.push({ id: card.id, reason: 'changed' }); continue; }
    try {
      const { seriesIndex, ...rest } = card.changes;
      const written = await client.setFields(details.libraryId, card.id, seriesIndex === undefined ? rest : { ...rest, series_index: seriesIndex }, signal);
      (confirmed(card.changes, written) ? applied : unverified).push(card.id);
    } catch (failure) {
      const code = failure instanceof CalibreError ? failure.code : 'failed';
      if (code === 'forbidden' || code === 'unauthorized' || code === 'missing_password') {
        // The account cannot write at all; the rest would fail the same way.
        error = code;
        for (const rest of details.books.slice(index)) skipped.push({ id: rest.id, reason: code });
        break;
      }
      skipped.push({ id: card.id, reason: 'failed' });
    }
  }
  const done = applied.length + unverified.length;
  const phase = done === 0 ? 'failed' : skipped.length ? 'partial' : 'applied';
  return { phase, applied, unverified, skipped, ...(error ? { error } : {}) };
}
