// Metadata change proposals: the model stages field changes with evidence,
// the user ticks the ones to apply in a confirmation card, and only then are
// they written. Each field is applied only while its current value still
// equals the value the card showed, and is read back afterwards.
// Mirrors CalibreMate's stage_metadata_changes + human review flow.
import { LIBRARY } from '../shared/library.mjs';
import { canonicalJson, uniqueBy } from '../shared/cards.mjs';
import { CalibreError } from '../domain/calibre-error.mjs';
import { commentsHtml } from '../domain/comments.mjs';
import { FIELDS, MAX_CHANGES, currentValue, normalizeValue, planChanges, sameValue } from '../domain/metadata.mjs';
import { readBook } from './reads.mjs';

/**
 * Validate the model's changes against the book as it is now.
 * @returns `{ details }` with no-op changes dropped, or `{ status, ... }`.
 */
export async function stageChanges({ client, libraryId, bookId, changes, signal }) {
  if (!LIBRARY.test(libraryId ?? '') || !Number.isSafeInteger(bookId) || bookId <= 0) return { status: 'invalid_book' };
  if (!Array.isArray(changes) || changes.length === 0) return { status: 'no_changes' };
  if (changes.length > MAX_CHANGES) return { status: 'too_many_changes', max: MAX_CHANGES };
  const raw = await readBook(client, libraryId, bookId, signal);
  if (!raw) return { status: 'book_not_found' };
  const plan = planChanges(raw, changes);
  if (plan.status) return plan;
  const title = typeof raw.title === 'string' ? raw.title.slice(0, 200) : `#${bookId}`;
  return { details: { libraryId, bookId, bookTitle: title, lastModified: typeof raw.last_modified === 'string' ? raw.last_modified : null, changes: plan.changes } };
}

/** Validate card details; null when anything is out of shape. */
export function parseDetails(value) {
  if (!value || typeof value !== 'object' || !LIBRARY.test(value.libraryId ?? '')) return null;
  if (!Number.isSafeInteger(value.bookId) || value.bookId <= 0) return null;
  if (!Array.isArray(value.changes) || value.changes.length === 0 || value.changes.length > MAX_CHANGES) return null;
  if (!value.changes.every(c => c && FIELDS.includes(c.field))) return null;
  // A field repeated with the same value is kept once; with another value the card is invalid.
  // Values compare as written, as the browser compares them before it offers the card.
  const unique = uniqueBy(value.changes, c => c.field, c => canonicalJson(c.to));
  if (unique.conflict) return null;
  const normalized = unique.list.map(c => ({ ...c, to: normalizeValue(c.field, c.to) }));
  if (normalized.some(c => c.to === null)) return null;
  const changes = normalized.map(c => ({ field: c.field, from: c.from ?? null, to: c.to, evidence: String(c.evidence ?? '').slice(0, 80), reason: String(c.reason ?? '').slice(0, 300), selected: c.selected !== false }));
  return { libraryId: value.libraryId, bookId: value.bookId, bookTitle: String(value.bookTitle ?? '').slice(0, 200), changes };
}

/** Calibre set-fields values for the selected changes. */
function setFieldsFor(changes, raw) {
  const out = {};
  for (const { field, to } of changes) {
    switch (field) {
      // Calibre replaces the whole identifier map, so keep the others and drop isbn to clear it.
      case 'isbn': {
        const { isbn: _old, ...others } = raw?.identifiers && typeof raw.identifiers === 'object' ? raw.identifiers : {};
        out.identifiers = to ? { ...others, isbn: to } : others;
        break;
      }
      // Calibre keeps the month of a partial date stable by storing mid-month.
      case 'pubdate': out.pubdate = (to.length === 4 ? `${to}-01-15` : to.length === 7 ? `${to}-15` : to) + 'T12:00:00+00:00'; break;
      case 'seriesIndex': out.series_index = to; break;
      case 'comments': out.comments = to ? commentsHtml(to) : ''; break;
      default: out[field] = to;
    }
  }
  return out;
}

/**
 * Apply the selected fields of a card.
 * @param current - the book's raw metadata when the caller has just read it.
 * @returns `{ phase, applied, unverified, skipped, error? }`.
 */
export async function applyChanges({ client, details, fields, signal, current }) {
  const wanted = details.changes.filter(c => fields.includes(c.field));
  const skipped = [], applied = [], unverified = [];
  const raw = current ?? await readBook(client, details.libraryId, details.bookId, signal);
  if (!raw) return { phase: 'failed', applied, unverified, skipped: wanted.map(c => ({ field: c.field, reason: 'missing' })) };
  const ready = [];
  for (const change of wanted) {
    if (sameValue(change.field, currentValue(raw, change.field), change.from)) ready.push(change);
    else skipped.push({ field: change.field, reason: 'changed' });
  }
  if (ready.length) {
    try {
      await client.setFields(details.libraryId, details.bookId, setFieldsFor(ready, raw), signal);
    } catch (error) {
      const code = error instanceof CalibreError ? error.code : 'failed';
      for (const change of ready) skipped.push({ field: change.field, reason: code });
      return { phase: 'failed', applied, unverified, skipped, error: code };
    }
    const after = await readBook(client, details.libraryId, details.bookId, signal);
    for (const change of ready) (sameValue(change.field, currentValue(after, change.field), change.to) ? applied : unverified).push(change.field);
  }
  const done = applied.length + unverified.length;
  return { phase: done === 0 ? 'failed' : skipped.length ? 'partial' : 'applied', applied, unverified, skipped };
}
