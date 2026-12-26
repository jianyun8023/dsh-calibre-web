// Metadata edits the owner makes in the library panel. The edit form sends
// only the fields the user changed and the `last_modified` it loaded; the Host
// refuses the save when the book changed since, writes through Calibre's
// set-fields endpoint, and returns the book as Calibre stored it.
import { LIBRARY } from '../shared/library.mjs';
import { CalibreError } from '../domain/calibre-error.mjs';
import { commentsHtml } from '../domain/comments.mjs';
import { bookCard } from './book-card.mjs';

const LANGUAGE = /^[a-z]{2,3}$/;
const IDENTIFIER = /^[a-z0-9_.-]{1,40}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const text = (value, max) => typeof value === 'string' && value.length <= max ? value.trim() : null;
const list = (value, max, itemMax) => Array.isArray(value) && value.length <= max && value.every(v => typeof v === 'string' && v.length <= itemMax)
  ? [...new Set(value.map(v => v.trim()).filter(Boolean))] : null;

function customValue(column, value) {
  if (value === null || value === '') return { ok: true, value: null };
  switch (column.datatype) {
    case 'text': case 'comments': case 'enumeration': {
      if (column.multiple) {
        const items = list(value, 200, 200);
        return items ? { ok: true, value: items } : { ok: false };
      }
      const v = text(value, column.datatype === 'comments' ? 20000 : 1000);
      if (v === null) return { ok: false };
      if (column.datatype === 'enumeration' && v && !column.enumValues?.includes(v)) return { ok: false };
      return { ok: true, value: column.datatype === 'comments' ? commentsHtml(v) : v };
    }
    case 'int': return Number.isSafeInteger(value) ? { ok: true, value } : { ok: false };
    case 'float': return Number.isFinite(value) ? { ok: true, value } : { ok: false };
    case 'bool': return typeof value === 'boolean' ? { ok: true, value } : { ok: false };
    case 'rating': return Number.isInteger(value) && value >= 0 && value <= 5 ? { ok: true, value: value * 2 } : { ok: false };
    case 'datetime': return typeof value === 'string' && DATE.test(value) ? { ok: true, value: value + 'T12:00:00+00:00' } : { ok: false };
    default: return { ok: false };
  }
}

/**
 * Validate the form's changes and map them to Calibre's set-fields values.
 * @returns `{ changes }` or `{ error, field }`.
 */
export function parseChanges(input, customColumns = []) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'invalid_changes' };
  const out = {};
  const columns = new Map(customColumns.filter(c => c.editable).map(c => [c.key, c]));
  for (const [field, value] of Object.entries(input)) {
    switch (field) {
      case 'title': { const v = text(value, 500); if (!v) return { error: 'invalid_value', field }; out.title = v; break; }
      case 'authors': { const v = list(value, 50, 200); if (!v?.length) return { error: 'invalid_value', field }; out.authors = v; break; }
      case 'tags': { const v = list(value, 200, 200); if (!v) return { error: 'invalid_value', field }; out.tags = v; break; }
      case 'publisher': case 'series': { const v = text(value, 500); if (v === null) return { error: 'invalid_value', field }; out[field] = v; break; }
      case 'series_index': if (!Number.isFinite(value) || value < 0 || value > 100000) return { error: 'invalid_value', field }; out.series_index = value; break;
      case 'rating': if (!Number.isInteger(value) || value < 0 || value > 5) return { error: 'invalid_value', field }; out.rating = value * 2; break;
      case 'pubdate':
        if (value !== null && !(typeof value === 'string' && DATE.test(value))) return { error: 'invalid_value', field };
        out.pubdate = value === null ? null : value + 'T12:00:00+00:00';
        break;
      case 'languages': {
        const v = list(value, 20, 3);
        if (!v || !v.every(code => LANGUAGE.test(code))) return { error: 'invalid_value', field };
        out.languages = v;
        break;
      }
      case 'identifiers': {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'invalid_value', field };
        const entries = Object.entries(value);
        if (entries.length > 30 || !entries.every(([k, v]) => IDENTIFIER.test(k) && typeof v === 'string' && v.trim() && v.length <= 300)) {
          return { error: 'invalid_value', field };
        }
        out.identifiers = Object.fromEntries(entries.map(([k, v]) => [k.toLowerCase(), v.trim()]));
        break;
      }
      case 'comments': { const v = text(value, 50000); if (v === null) return { error: 'invalid_value', field }; out.comments = v ? commentsHtml(v) : ''; break; }
      default: {
        const column = columns.get(field);
        if (!column) return { error: 'field_not_editable', field };
        const parsed = customValue(column, value);
        if (!parsed.ok) return { error: 'invalid_value', field };
        out[field] = parsed.value;
      }
    }
  }
  if (Object.keys(out).length === 0) return { error: 'no_changes' };
  return { changes: out };
}

/** Manual edits and deletes are authorized per request, independent of AI cards. */
export async function editBook(runtime, view, { libraryId, bookId, lastModified, changes }) {
  if (!runtime.allowWrites()) return { status: 'writes_disabled' };
  if (!LIBRARY.test(libraryId ?? '') || !Number.isSafeInteger(bookId) || bookId <= 0) return { status: 'invalid_request' };
  if (typeof lastModified !== 'string' || !lastModified) return { status: 'invalid_request' };
  const { customColumns } = await view.meta(libraryId);
  const parsed = parseChanges(changes, customColumns);
  if (parsed.error) return { status: parsed.error, ...(parsed.field ? { field: parsed.field } : {}) };
  const client = runtime.client();
  const detail = raw => bookCard(bookId, raw, runtime.rules(), { detail: true, customColumns });
  const current = (await client.books(libraryId, [bookId]))?.[String(bookId)];
  if (!current) return { status: 'book_not_found' };
  if (current.last_modified !== lastModified) return { status: 'conflict', book: detail(current) };
  try {
    await client.setFields(libraryId, bookId, parsed.changes);
  } catch (error) {
    if (error instanceof CalibreError && ['forbidden', 'unauthorized', 'missing_password', 'insecure_basic'].includes(error.code)) return { status: error.code };
    throw error;
  }
  const raw = (await client.books(libraryId, [bookId]))?.[String(bookId)];
  if (!raw) return { status: 'book_not_found' };
  view.invalidate();
  return { status: 'saved', book: detail(raw), fields: Object.keys(parsed.changes) };
}

export async function deleteBook(runtime, view, { libraryId, bookId }) {
  if (!runtime.allowDeletes()) return { status: 'deletes_disabled' };
  if (!LIBRARY.test(libraryId ?? '') || !Number.isSafeInteger(bookId) || bookId <= 0) return { status: 'invalid_request' };
  const client = runtime.client();
  const raw = (await client.books(libraryId, [bookId]))?.[String(bookId)];
  if (!raw) return { status: 'book_not_found' };
  await client.deleteBooks(libraryId, [bookId]);
  if ((await client.books(libraryId, [bookId]))?.[String(bookId)]) return { status: 'still_present' };
  view.removed(libraryId, bookId);
  return { status: 'deleted', id: bookId, title: typeof raw.title === 'string' ? raw.title.slice(0, 200) : '' };
}
