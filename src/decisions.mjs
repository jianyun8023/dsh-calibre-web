// Decision cards: the model recommends, per book, delete (move to Calibre's
// trash), update (field changes with evidence) or keep, with a reason. The
// user changes any choice in the card, confirms deletions explicitly, and
// only then does the Host act. Every book is re-read first: one that changed
// since the card was made is skipped, and a duplicate group is never emptied.
import { CalibreError } from './calibre-client.mjs';
import { applyChanges, normalizeValue, proposeChanges, FIELDS } from './propose-changes.mjs';
import { boxsetMatch } from './title-rules.mjs';
import { BOXSET_TAG } from './quality.mjs';

export const DECISIONS_ACTION = 'calibre.book-decisions';
export const DECISIONS = ['delete', 'update', 'keep'];
const LIBRARY = /^[\w.-]{1,80}$/;
const GROUP = /^[\w.:-]{1,60}$/;
const MAX_ITEMS = 50;
const text = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';

/**
 * Validate the model's decisions against the books as they are now.
 * @returns `{ card, items }` or `{ status, ... }`.
 */
export async function proposeDecisions({ client, libraryId, items, summary, signal }) {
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
        const staged = await proposeChanges({ client, libraryId, bookId: item.id, changes: item.changes, signal });
        if (staged.status === 'nothing_to_change' && item.decision !== 'update') changes = [];
        else if (!staged.card) return { ...staged, id: item.id };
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
  const count = (d) => out.filter(i => i.decision === d).length;
  const parts = [['delete', '删除'], ['update', '修改'], ['keep', '保留']].filter(([d]) => count(d)).map(([d, label]) => `${label} ${count(d)}`);
  const card = {
    action: DECISIONS_ACTION,
    title: `${out.length} 本书的处置建议（${parts.join('，')}）`,
    brief: (text(summary, 300) || '按审查结果给出的处置建议。') + ' 每本书可改成删除、修改或保留；确认后才执行，删除的书会移到 Calibre 回收站。',
    details: { libraryId, items: out },
  };
  return { card, items: out };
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

export const detailsSchema = {
  safeParse(value) {
    const data = parseDetails(value);
    return data ? { success: true, data } : { success: false, error: new Error('Invalid Calibre decision card') };
  },
};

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

/** The action-card kind for `calibre.book-decisions`. */
export function decisionsKind({ runtime, actionCards, onWritten = () => {} }) {
  return {
    action: DECISIONS_ACTION,
    details: detailsSchema,
    verbs: { apply: { global: true, writes: true } },
    openPhases: ['failed'],
    statusGuidance: 'Calibre decision cards report what the user chose and what was done: deleted books went to Calibre\'s trash; skipped books changed meanwhile, failed, or were the last copy of a group.',
    statusFields: ['deleted', 'updated', 'kept', 'skipped', 'error'],
    async act(agent, proposal, verb, payload) {
      if (verb !== 'apply') return { status: 'refused', reason: 'unavailable' };
      const previous = actionCards.view(agent.session).decisions?.[proposal.cardId];
      if (previous && previous.phase !== 'failed') return { status: 'settled', decision: previous };
      const parsed = parseChoices(proposal.details, payload);
      if (parsed.error) return { status: 'refused', reason: parsed.error };
      const wantsDelete = [...parsed.choices.values()].includes('delete');
      const wantsUpdate = [...parsed.choices.values()].includes('update');
      if (wantsDelete && !runtime.allowDeletes()) return { status: 'refused', reason: 'deletes_disabled' };
      if (wantsUpdate && !runtime.allowWrites()) return { status: 'refused', reason: 'writes_disabled' };
      let client;
      try { client = runtime.client(); } catch { return { status: 'refused', reason: 'not_configured' }; }
      let outcome;
      try {
        outcome = await applyDecisions({ client, details: proposal.details, choices: parsed.choices, fields: parsed.fields });
      } catch (failure) {
        outcome = { phase: 'failed', deleted: [], updated: [], kept: [], skipped: [], error: failure instanceof CalibreError ? failure.code : 'unreachable' };
      }
      if (outcome.deleted.length || outcome.updated.length) onWritten();
      const { phase, ...data } = outcome;
      const decision = { cardId: proposal.cardId, action: DECISIONS_ACTION, phase, data };
      actionCards.record(agent, decision);
      return { status: 'settled', decision };
    },
  };
}
