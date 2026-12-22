// Metadata change proposals: the model stages field changes with evidence,
// the user ticks the ones to apply in a confirmation card, and only then are
// they written. Each field is applied only while its current value still
// equals the value the card showed, and is read back afterwards.
// Mirrors CalibreMate's stage_metadata_changes + human review flow.
import { CalibreError } from './calibre-client.mjs';
import { plainText } from './http-api.mjs';
import { isInvalidISBN } from './quality.mjs';
import { commentsHtml } from './edit-book.mjs';

export const UPDATE_ACTION = 'calibre.update-metadata';
export const FIELDS = ['title', 'authors', 'isbn', 'publisher', 'pubdate', 'tags', 'series', 'seriesIndex', 'languages', 'comments'];
export const FIELD_LABELS = { title: '书名', authors: '作者', isbn: 'ISBN', publisher: '出版社', pubdate: '出版日期', tags: '标签',
  series: '丛书', seriesIndex: '丛书序号', languages: '语言', comments: '简介' };
const IDENTITY = new Set(['title', 'authors', 'isbn']);
// Values that mean "nobody filled this in"; replacing them is a completion, not an overwrite.
const PLACEHOLDERS = new Set(['未知', '佚名', '不详', 'unknown', 'administrator', 'administer', 'admin', 'calibre', 'none', 'null', 'n/a']);
export const isPlaceholder = (v) => typeof v === 'string' && PLACEHOLDERS.has(v.trim().toLowerCase());
const LIBRARY = /^[\w.-]{1,80}$/;
const MAX_CHANGES = 10;

const list = (value, max, itemMax) => Array.isArray(value) && value.length <= max && value.every(v => typeof v === 'string' && v.trim() && v.length <= itemMax)
  ? [...new Set(value.map(v => v.trim()))] : null;
const isbnDigits = (value) => String(value ?? '').replace(/[\s-]/g, '').toUpperCase();
const isRealIsbn = (digits) => /^(?:\d{9}[\dX]|\d{13})$/.test(digits) && !isInvalidISBN(digits);
/** Where a value may come from; anything else (a web page, a guess) is refused. */
export const EVIDENCE = /^(?:copyrightPage|opf|rules|current|catalog:[\w.-]{1,40})$/;
const realDate = (iso) => {
  if (typeof iso !== 'string') return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1000 ? null : d.toISOString().slice(0, 10);
};

/** Current value of one field as the card shows it. */
export function currentValue(raw, field) {
  switch (field) {
    case 'title': return typeof raw?.title === 'string' ? raw.title : '';
    case 'authors': return Array.isArray(raw?.authors) ? raw.authors : [];
    case 'isbn': return isbnDigits(raw?.identifiers?.isbn ?? raw?.isbn ?? '');
    case 'publisher': return typeof raw?.publisher === 'string' ? raw.publisher : '';
    case 'pubdate': return realDate(raw?.pubdate) ?? '';
    case 'tags': return Array.isArray(raw?.tags) ? raw.tags : [];
    case 'series': return typeof raw?.series === 'string' ? raw.series : '';
    case 'seriesIndex': return typeof raw?.series === 'string' && raw.series && Number.isFinite(raw?.series_index) ? raw.series_index : null;
    case 'languages': return Array.isArray(raw?.languages) ? raw.languages : [];
    case 'comments': return plainText(raw?.comments);
    default: return null;
  }
}

/** Normalize one proposed value; null when it is not valid for the field. */
export function normalizeValue(field, value) {
  switch (field) {
    case 'title': case 'publisher': case 'series': {
      if (typeof value !== 'string' || value.length > 500) return null;
      const v = value.trim();
      return field === 'title' && !v ? null : v;
    }
    case 'authors': { const v = list(value, 50, 200); return v?.length ? v : null; }
    case 'tags': return list(value, 100, 200);
    case 'languages': { const v = list(value, 10, 3); return v && v.every(c => /^[a-z]{2,3}$/.test(c)) ? v : null; }
    // An empty value clears an ISBN field that holds something else, such as a shop code.
    case 'isbn': { if (typeof value === 'string' && value.trim() === '') return ''; const v = isbnDigits(value); return isRealIsbn(v) ? v : null; }
    case 'pubdate': {
      if (typeof value === 'number' && Number.isInteger(value)) value = String(value);
      if (typeof value !== 'string') return null;
      const v = value.trim();
      const year = Number(v.slice(0, 4));
      if (!(year >= 1000 && year <= new Date().getFullYear() + 1)) return null;
      if (/^\d{4}$/.test(v)) return v;
      if (/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) return v;
      return /^\d{4}-\d{2}-\d{2}$/.test(v) && realDate(v + 'T00:00:00Z') === v ? v : null;
    }
    case 'seriesIndex': return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 100000 ? value : null;
    case 'comments': return typeof value === 'string' && value.length <= 20000 ? value.trim() : null;
    default: return null;
  }
}

const same = (field, a, b) => {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (field === 'tags') return JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...(b ?? [])].sort());
    return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
  }
  if (field === 'pubdate' && typeof a === 'string' && typeof b === 'string' && /^\d{4}(-\d{2})?$/.test(b)) return a.slice(0, b.length) === b;
  return (a ?? '') === (b ?? '');
};

/**
 * Validate the model's changes against the book as it is now.
 * @returns `{ card, changes }` with no-op changes dropped, or `{ status, ... }`.
 */
export async function proposeChanges({ client, libraryId, bookId, changes, summary, signal }) {
  if (!LIBRARY.test(libraryId ?? '') || !Number.isSafeInteger(bookId) || bookId <= 0) return { status: 'invalid_book' };
  if (!Array.isArray(changes) || changes.length === 0) return { status: 'no_changes' };
  if (changes.length > MAX_CHANGES) return { status: 'too_many_changes', max: MAX_CHANGES };
  const raw = (await client.books(libraryId, [bookId], signal))?.[String(bookId)];
  if (!raw) return { status: 'book_not_found' };
  const out = [];
  const seen = new Set();
  for (const change of changes) {
    const field = change?.field;
    if (!FIELDS.includes(field)) return { status: 'unsupported_field', field, fields: FIELDS };
    if (seen.has(field)) return { status: 'duplicate_field', field };
    seen.add(field);
    const to = normalizeValue(field, change.value);
    if (to === null) return { status: 'invalid_value', field };
    const evidence = typeof change.evidence === 'string' ? change.evidence.trim().slice(0, 80) : '';
    const reason = typeof change.reason === 'string' ? change.reason.trim().slice(0, 300) : '';
    if (!evidence) return { status: 'evidence_required', field, hint: 'Name the evidence: copyrightPage, opf, catalog:<id>, rules, or current (only to normalize the existing value).' };
    if (!EVIDENCE.test(evidence)) return { status: 'invalid_evidence', field, evidence,
      hint: 'Evidence must be copyrightPage, opf, catalog:<id from calibre_catalog_lookup>, rules, or current. Web search results are not evidence; leave the field out instead.' };
    const from = currentValue(raw, field);
    if (same(field, from, to)) continue;
    if (field === 'seriesIndex' && !(seen.has('series') ? normalizeValue('series', changes.find(c => c.field === 'series')?.value) : currentValue(raw, 'series'))) {
      return { status: 'series_required', field };
    }
    // Identity overwrites start unticked, completions ticked (CalibreMate review defaults).
    const empty = from === '' || from === null || isPlaceholder(from) ||
      (Array.isArray(from) && (from.length === 0 || from.every(isPlaceholder))) ||
      (field === 'isbn' && !isRealIsbn(from));
    out.push({ field, from, to, evidence, reason, selected: !(IDENTITY.has(field) && !empty) });
  }
  if (out.length === 0) return { status: 'nothing_to_change', note: 'Every proposed value equals the current one.' };
  const title = typeof raw.title === 'string' ? raw.title.slice(0, 200) : `#${bookId}`;
  const card = {
    action: UPDATE_ACTION,
    title: `修改《${title}》的 ${out.length} 项元数据`,
    brief: (typeof summary === 'string' && summary.trim() ? summary.trim().slice(0, 300) : '按证据整理的元数据修改。') + ' 勾选要应用的项，确认后才写入 Calibre。',
    details: { libraryId, bookId, bookTitle: title, lastModified: typeof raw.last_modified === 'string' ? raw.last_modified : null, changes: out },
  };
  return { card, changes: out };
}

/** Validate card details; null when anything is out of shape. */
export function parseDetails(value) {
  if (!value || typeof value !== 'object' || !LIBRARY.test(value.libraryId ?? '')) return null;
  if (!Number.isSafeInteger(value.bookId) || value.bookId <= 0) return null;
  if (!Array.isArray(value.changes) || value.changes.length === 0 || value.changes.length > MAX_CHANGES) return null;
  const seen = new Map();
  const changes = [];
  for (const c of value.changes) {
    if (!c || !FIELDS.includes(c.field)) return null;
    const to = normalizeValue(c.field, c.to);
    if (to === null) return null;
    // A field repeated with the same value is kept once; with another value the card is invalid.
    if (seen.has(c.field)) { if (seen.get(c.field) !== JSON.stringify(to)) return null; continue; }
    seen.set(c.field, JSON.stringify(to));
    changes.push({ field: c.field, from: c.from ?? null, to, evidence: String(c.evidence ?? '').slice(0, 80), reason: String(c.reason ?? '').slice(0, 300), selected: c.selected !== false });
  }
  return { libraryId: value.libraryId, bookId: value.bookId, bookTitle: String(value.bookTitle ?? '').slice(0, 200), changes };
}

export const detailsSchema = {
  safeParse(value) {
    const data = parseDetails(value);
    return data ? { success: true, data } : { success: false, error: new Error('Invalid Calibre metadata card') };
  },
};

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
 * @returns `{ phase, applied, unverified, skipped, error? }`.
 */
export async function applyChanges({ client, details, fields, signal }) {
  const wanted = details.changes.filter(c => fields.includes(c.field));
  const skipped = [], applied = [], unverified = [];
  const raw = (await client.books(details.libraryId, [details.bookId], signal))?.[String(details.bookId)];
  if (!raw) return { phase: 'failed', applied, unverified, skipped: wanted.map(c => ({ field: c.field, reason: 'missing' })) };
  const ready = [];
  for (const change of wanted) {
    if (same(change.field, currentValue(raw, change.field), change.from)) ready.push(change);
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
    const after = (await client.books(details.libraryId, [details.bookId], signal))?.[String(details.bookId)];
    for (const change of ready) (same(change.field, currentValue(after, change.field), change.to) ? applied : unverified).push(change.field);
  }
  const done = applied.length + unverified.length;
  return { phase: done === 0 ? 'failed' : skipped.length ? 'partial' : 'applied', applied, unverified, skipped };
}

/** The action-card kind for `calibre.update-metadata`. */
export function updateMetadataKind({ runtime, actionCards, onWritten = () => {} }) {
  return {
    action: UPDATE_ACTION,
    details: detailsSchema,
    verbs: { apply: { global: true, writes: true } },
    openPhases: ['failed'],
    statusGuidance: 'Calibre metadata cards report the fields written after the user confirmed them; skipped fields changed in Calibre meanwhile or failed.',
    statusFields: ['applied', 'unverified', 'skipped', 'error'],
    async act(agent, proposal, verb, payload) {
      if (verb !== 'apply') return { status: 'refused', reason: 'unavailable' };
      const previous = actionCards.view(agent.session).decisions?.[proposal.cardId];
      if (previous && previous.phase !== 'failed') return { status: 'settled', decision: previous };
      if (!runtime.allowWrites()) return { status: 'refused', reason: 'writes_disabled' };
      const offered = proposal.details.changes.map(c => c.field);
      const fields = Array.isArray(payload?.fields) ? payload.fields.filter(f => offered.includes(f)) : offered;
      if (fields.length === 0) return { status: 'refused', reason: 'nothing_selected' };
      let client;
      try { client = runtime.client(); } catch { return { status: 'refused', reason: 'not_configured' }; }
      let outcome;
      try {
        outcome = await applyChanges({ client, details: proposal.details, fields });
      } catch (failure) {
        outcome = { phase: 'failed', applied: [], unverified: [], skipped: [], error: failure instanceof CalibreError ? failure.code : 'unreachable' };
      }
      if (outcome.applied.length || outcome.unverified.length) onWritten();
      const { phase, ...data } = outcome;
      const decision = { cardId: proposal.cardId, action: UPDATE_ACTION, phase, data };
      actionCards.record(agent, decision);
      return { status: 'settled', decision };
    },
  };
}
