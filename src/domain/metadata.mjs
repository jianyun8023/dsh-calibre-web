// Metadata proposals have stricter field, identity and evidence rules than manual edits.
import { plainText } from './comments.mjs';
import { isInvalidISBN } from './quality.mjs';

export const FIELDS = ['title', 'authors', 'isbn', 'publisher', 'pubdate', 'tags', 'series', 'seriesIndex', 'languages', 'comments'];
const IDENTITY = new Set(['title', 'authors', 'isbn']);
// Values that mean "nobody filled this in"; replacing them is a completion, not an overwrite.
const PLACEHOLDERS = new Set(['未知', '佚名', '不详', 'unknown', 'administrator', 'administer', 'admin', 'calibre', 'none', 'null', 'n/a']);
const isPlaceholder = (v) => typeof v === 'string' && PLACEHOLDERS.has(v.trim().toLowerCase());
export const MAX_CHANGES = 10;

const list = (value, max, itemMax) => Array.isArray(value) && value.length <= max && value.every(v => typeof v === 'string' && v.trim() && v.length <= itemMax)
  ? [...new Set(value.map(v => v.trim()))] : null;
const isbnDigits = (value) => String(value ?? '').replace(/[\s-]/g, '').toUpperCase();
const isRealIsbn = (digits) => /^(?:\d{9}[\dX]|\d{13})$/.test(digits) && !isInvalidISBN(digits);
/** Where a value may come from; anything else (a web page, a guess) is refused. */
const EVIDENCE = /^(?:copyrightPage|opf|rules|current|catalog:[\w.-]{1,40})$/;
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

export const sameValue = (field, a, b) => {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (field === 'tags') return JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...(b ?? [])].sort());
    return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
  }
  if (field === 'pubdate' && typeof a === 'string' && typeof b === 'string' && /^\d{4}(-\d{2})?$/.test(b)) return a.slice(0, b.length) === b;
  return (a ?? '') === (b ?? '');
};

/** Compare the requested changes with one snapshot, including for batch proposals. */
export function planChanges(raw, changes) {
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
    if (sameValue(field, from, to)) continue;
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
  return { changes: out };
}
