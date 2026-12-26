// Decision cards: the model recommends, per book, delete (move to Calibre's
// trash), update (field changes with evidence) or keep, with a reason. The
// user changes any choice in the card, confirms deletions explicitly, and
// only then does the Host act. Every book is re-read first: one that changed
// since the card was made is skipped, and a duplicate group is never emptied.
import { LIBRARY } from '../shared/library.mjs';
import { CalibreError } from '../domain/calibre-error.mjs';
import { FIELDS, MAX_CHANGES, normalizeValue, planChanges } from '../domain/metadata.mjs';
import { applyChanges } from './propose-changes.mjs';
import { boxsetMatch } from '../domain/title-rules.mjs';
import { BOXSET_TAG } from '../shared/rules.mjs';

export const DECISIONS = ['delete', 'update', 'keep'];
const GROUP = /^[\w.:-]{1,60}$/;
const MAX_ITEMS = 50;
const text = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';

/**
 * Validate the model's decisions against the books as they are now.
 * @returns `{ details }` or `{ status, ... }`.
 */
export async function stageDecisions({ client, libraryId, items, signal }) {
  if (!LIBRARY.test(libraryId ?? '')) return { status: 'invalid_library' };
  if (!Array.isArray(items) || items.length === 0) return { status: 'no_items' };
  if (items.length > MAX_ITEMS) return { status: 'too_many_items', max: MAX_ITEMS };
  const ids = items.map(i => i?.id);
  if (!ids.every(id => Number.isSafeInteger(id) && id > 0)) return { status: 'invalid_ids' };
  const repeated = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  if (repeated.length) return { status: 'duplicate_ids', ids: repeated, hint: 'List each book once, with all its changes in one item.' };
  const raw = await client.books(libraryId, ids, signal);
  const out = [];
  for (const item of items) {
    const book = raw?.[String(item.id)];
    if (!book) return { status: 'book_not_found', id: item.id };
    if (!DECISIONS.includes(item.decision)) return { status: 'invalid_decision', id: item.id, decisions: DECISIONS };
    const reason = text(item.reason, 300);
    if (!reason) return { status: 'reason_required', id: item.id };
    if (item.group !== undefined && !GROUP.test(String(item.group))) return { status: 'invalid_group', id: item.id };
    let changes = [];
    if (item.changes !== undefined || item.decision === 'update') {
      if (!Array.isArray(item.changes) || item.changes.length === 0) {
        if (item.decision === 'update') return { status: 'changes_required', id: item.id };
      } else {
        if (item.changes.length > MAX_CHANGES) return { status: 'too_many_changes', max: MAX_CHANGES, id: item.id };
        const staged = planChanges(book, item.changes);
        if (staged.status === 'nothing_to_change' && item.decision !== 'update') changes = [];
        else if (staged.status) return { ...staged, id: item.id };
        else changes = staged.changes;
      }
    }
    if (item.decision === 'update' && changes.length === 0) return { status: 'nothing_to_change', id: item.id };
    const tags = Array.isArray(book.tags) ? book.tags : [];
    const formats = Array.isArray(book.formats) ? book.formats.map(f => String(f).toUpperCase()) : [];
    out.push({
      id: item.id, title: text(book.title, 200) || `#${item.id}`, authors: (book.authors ?? []).slice(0, 3).map(a => text(a, 80)),
      formats, lastModified: typeof book.last_modified === 'string' ? book.last_modified : null,
      decision: item.decision, reason, evidence: text(item.evidence, 80) || null,
      ...(item.group !== undefined ? { group: String(item.group) } : {}),
      ...(changes.length ? { changes } : {}),
      // Box sets hold several books: deleting one deserves a second look (CalibreMate adds a risk confirmation).
      ...(tags.includes(BOXSET_TAG) || boxsetMatch(String(book.title ?? '')).strong ? { boxset: true } : {}),
    });
  }
  // A duplicate group must keep at least one copy.
  const groups = new Map();
  for (const item of out) if (item.group) groups.set(item.group, [...(groups.get(item.group) ?? []), item]);
  for (const [group, members] of groups) {
    if (members.every(m => m.decision === 'delete')) return { status: 'group_without_keeper', group, hint: 'Recommend keeping at least one copy in each group.' };
  }
  return { details: { libraryId, items: out } };
}

/** Validate card details; null when anything is out of shape. */
export function parseDetails(value) {
  if (!value || typeof value !== 'object' || !LIBRARY.test(value.libraryId ?? '')) return null;
  if (!Array.isArray(value.items) || value.items.length === 0 || value.items.length > MAX_ITEMS) return null;
  const seen = new Map();
  const items = [];
  for (const item of value.items) {
    if (!item || !Number.isSafeInteger(item.id) || item.id <= 0 || !DECISIONS.includes(item.decision)) return null;
    // A repeated row is dropped when it says the same thing, and makes the card invalid otherwise.
    const key = JSON.stringify([item.decision, item.group ?? null, item.changes ?? null]);
    if (seen.has(item.id)) { if (seen.get(item.id) !== key) return null; continue; }
    seen.set(item.id, key);
    if (item.group !== undefined && !GROUP.test(String(item.group))) return null;
    const changes = [];
    if (item.changes !== undefined) {
      if (!Array.isArray(item.changes) || item.changes.length > 10) return null;
      const fields = new Set();
      for (const c of item.changes) {
        if (!c || !FIELDS.includes(c.field) || fields.has(c.field)) return null;
        fields.add(c.field);
        const to = normalizeValue(c.field, c.to);
        if (to === null) return null;
        changes.push({ field: c.field, from: c.from ?? null, to, evidence: String(c.evidence ?? '').slice(0, 80), reason: String(c.reason ?? '').slice(0, 300), selected: c.selected !== false });
      }
    }
    if (item.decision === 'update' && changes.length === 0) return null;
    items.push({ id: item.id, title: String(item.title ?? '').slice(0, 200), lastModified: typeof item.lastModified === 'string' ? item.lastModified : null,
      decision: item.decision, ...(item.group !== undefined ? { group: String(item.group) } : {}), ...(changes.length ? { changes } : {}) });
  }
  return { libraryId: value.libraryId, items };
}

/**
 * The user's choices from the card, checked against the card.
 * @returns `{ choices, fields }` or `{ error }`.
 */
export function parseChoices(details, payload) {
  const byId = new Map(details.items.map(i => [i.id, i]));
  const raw = payload?.choices && typeof payload.choices === 'object' ? payload.choices : null;
  if (!raw) return { error: 'choices_required' };
  const choices = new Map();
  for (const [key, choice] of Object.entries(raw)) {
    const id = Number(key);
    const item = byId.get(id);
    if (!item || !DECISIONS.includes(choice)) return { error: 'invalid_choice' };
    if (choice === 'update' && !item.changes?.length) return { error: 'invalid_choice' };
    choices.set(id, choice);
  }
  for (const item of details.items) if (!choices.has(item.id)) choices.set(item.id, 'keep');
  const fields = new Map();
  for (const item of details.items) {
    if (choices.get(item.id) !== 'update') continue;
    const offered = item.changes.map(c => c.field);
    const picked = Array.isArray(payload.fields?.[item.id]) ? payload.fields[item.id].filter(f => offered.includes(f)) : item.changes.filter(c => c.selected).map(c => c.field);
    if (picked.length === 0) return { error: 'no_fields_selected', id: item.id };
    fields.set(item.id, picked);
  }
  const deletes = details.items.filter(i => choices.get(i.id) === 'delete');
  if (deletes.length && payload.confirmDelete !== true) return { error: 'delete_not_confirmed' };
  const groups = new Map();
  for (const item of details.items) if (item.group) groups.set(item.group, [...(groups.get(item.group) ?? []), item]);
  for (const [group, members] of groups) {
    if (members.every(m => choices.get(m.id) === 'delete')) return { error: 'group_without_keeper', group };
  }
  return { choices, fields };
}

/**
 * Carry out the user's choices.
 * @returns `{ phase, deleted, updated, kept, skipped, error? }`.
 */
export async function applyDecisions({ client, details, choices, fields, signal }) {
  const deleted = [], updated = [], kept = [], skipped = [];
  const acting = details.items.filter(i => choices.get(i.id) !== 'keep');
  for (const item of details.items) if (choices.get(item.id) === 'keep') kept.push(item.id);
  // Also re-read the kept members of groups with a deletion, to know a copy really remains.
  const deleteGroups = new Set(acting.filter(i => choices.get(i.id) === 'delete' && i.group).map(i => i.group));
  const readIds = [...new Set([...acting.map(i => i.id), ...details.items.filter(i => i.group && deleteGroups.has(i.group)).map(i => i.id)])];
  const current = readIds.length ? await client.books(details.libraryId, readIds, signal) : {};
  const toDelete = [];
  let error;
  for (const item of acting) {
    const raw = current?.[String(item.id)];
    if (!raw) { skipped.push({ id: item.id, reason: 'missing' }); continue; }
    if (item.lastModified && raw.last_modified !== item.lastModified) { skipped.push({ id: item.id, reason: 'changed' }); continue; }
    if (choices.get(item.id) === 'delete') { toDelete.push(item.id); continue; }
    const outcome = await applyChanges({ client, details: { libraryId: details.libraryId, bookId: item.id, changes: item.changes }, fields: fields.get(item.id), signal });
    if (outcome.applied.length || outcome.unverified.length) updated.push({ id: item.id, fields: [...outcome.applied, ...outcome.unverified], ...(outcome.skipped.length ? { skipped: outcome.skipped } : {}) });
    else { skipped.push({ id: item.id, reason: outcome.error ?? outcome.skipped[0]?.reason ?? 'failed' }); if (outcome.error) error = outcome.error; }
  }
  // Never delete the last remaining copy of a group, even if others vanished meanwhile.
  const groups = new Map();
  for (const item of details.items) if (item.group) groups.set(item.group, [...(groups.get(item.group) ?? []), item.id]);
  const survivors = (group) => groups.get(group).filter(id => !toDelete.includes(id) && Boolean(current?.[String(id)]));
  for (const item of details.items) {
    if (!item.group || !toDelete.includes(item.id)) continue;
    if (survivors(item.group).length === 0) {
      toDelete.splice(toDelete.indexOf(item.id), 1);
      skipped.push({ id: item.id, reason: 'last_in_group' });
    }
  }
  if (toDelete.length) {
    try {
      await client.deleteBooks(details.libraryId, toDelete, signal);
      const after = await client.books(details.libraryId, toDelete, signal);
      for (const id of toDelete) (after?.[String(id)] ? skipped.push({ id, reason: 'still_present' }) : deleted.push(id));
    } catch (failure) {
      error = failure instanceof CalibreError ? failure.code : 'failed';
      for (const id of toDelete) skipped.push({ id, reason: error });
    }
  }
  const done = deleted.length + updated.length;
  const phase = acting.length === 0 ? 'kept' : done === 0 ? 'failed' : skipped.length ? 'partial' : 'applied';
  return { phase, deleted, updated, kept, skipped, ...(error ? { error } : {}) };
}
