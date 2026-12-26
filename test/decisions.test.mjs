import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CalibreError } from '../src/domain/calibre-error.mjs';
import { decisionsKind } from '../src/host/action-cards.mjs';
import { proposeDecisions } from '../src/host/proposals.mjs';
import { applyDecisions, parseChoices, parseDetails } from '../src/application/decisions.mjs';

const book = (patch) => ({ title: 'T', authors: ['A'], tags: [], formats: ['EPUB'], languages: ['zho'], publisher: 'P', identifiers: {}, last_modified: 'v1', ...patch });

function fakeClient(library) {
  const deletes = [], writes = [];
  return {
    deletes, writes,
    async books(_l, ids) { return Object.fromEntries(ids.map(id => [String(id), library[id] ?? null])); },
    async deleteBooks(_l, ids) {
      if (ids.some(id => library[id]?.locked)) throw new CalibreError('forbidden', 'no', 403);
      deletes.push([...ids]);
      for (const id of ids) delete library[id];
    },
    async setFields(_l, id, changes) { writes.push([id, changes]); library[id] = { ...library[id], ...changes, last_modified: 'v2' }; return library[id]; },
  };
}

const library = () => ({
  1: book({ title: '三体', isbn: '9787536692930', identifiers: { isbn: '9787536692930' } }),
  2: book({ title: '三体（精装）', identifiers: { isbn: '9787536692930' } }),
  3: book({ title: '关注微信公众号送书', authors: ['admin'] }),
  4: book({ title: '红楼梦', tags: ['免费送书'] }),
  5: book({ title: '三体全集（套装共3册）' }),
});

test('proposals need reasons, valid decisions and a keeper per group', async () => {
  const client = fakeClient(library());
  const base = { client, libraryId: 'library' };
  assert.equal((await proposeDecisions({ ...base, items: [{ id: 3, decision: 'remove', reason: 'x' }] })).status, 'invalid_decision');
  assert.equal((await proposeDecisions({ ...base, items: [{ id: 3, decision: 'delete' }] })).status, 'reason_required');
  assert.equal((await proposeDecisions({ ...base, items: [{ id: 9, decision: 'delete', reason: 'x' }] })).status, 'book_not_found');
  assert.equal((await proposeDecisions({ ...base, items: [{ id: 4, decision: 'update', reason: 'x' }] })).status, 'changes_required');
  assert.equal((await proposeDecisions({ ...base, items: [
    { id: 1, decision: 'delete', reason: 'dup', group: 'dup-1' }, { id: 2, decision: 'delete', reason: 'dup', group: 'dup-1' }] })).status, 'group_without_keeper');
  const r = await proposeDecisions({ ...base, summary: '清理', items: [
    { id: 1, decision: 'keep', reason: '信息完整', group: 'dup-1' },
    { id: 2, decision: 'delete', reason: '重复副本', group: 'dup-1', evidence: 'duplicate' },
    { id: 3, decision: 'delete', reason: '推广壳', evidence: 'audit' },
    { id: 4, decision: 'update', reason: '去掉推广标签', changes: [{ field: 'tags', value: [], evidence: 'rules' }] },
    { id: 5, decision: 'keep', reason: '套装' },
  ] });
  assert.equal(r.card.action, 'calibre.book-decisions');
  assert.match(r.card.title, /删除 2，修改 1，保留 2/);
  assert.equal(r.items.find(i => i.id === 5).boxset, true);
  assert.ok(parseDetails(r.card.details));
});

test('repeated books: the tool names them, the card keeps an identical row once', async () => {
  const client = fakeClient(library());
  const r = await proposeDecisions({ client, libraryId: 'library', items: [{ id: 3, decision: 'delete', reason: 'a' }, { id: 3, decision: 'keep', reason: 'b' }] });
  assert.deepEqual(r, { status: 'duplicate_ids', ids: [3], hint: 'List each book once, with all its changes in one item.' });
  const { card } = await proposeDecisions({ client, libraryId: 'library', items: [{ id: 3, decision: 'delete', reason: 'a' }, { id: 4, decision: 'keep', reason: 'k' }] });
  const items = card.details.items;
  assert.deepEqual(parseDetails({ ...card.details, items: [...items, items[0]] }).items.map(i => i.id), [3, 4]);
  assert.equal(parseDetails({ ...card.details, items: [...items, { ...items[0], decision: 'keep' }] }), null);
});

test('choices must confirm deletions and keep a copy per group', async () => {
  const client = fakeClient(library());
  const { card } = await proposeDecisions({ client, libraryId: 'library', items: [
    { id: 1, decision: 'keep', reason: 'k', group: 'dup-1' }, { id: 2, decision: 'delete', reason: 'd', group: 'dup-1' },
    { id: 4, decision: 'update', reason: 'u', changes: [{ field: 'tags', value: [], evidence: 'rules' }] }] });
  const details = parseDetails(card.details);
  assert.equal(parseChoices(details, {}).error, 'choices_required');
  assert.equal(parseChoices(details, { choices: { 2: 'delete' } }).error, 'delete_not_confirmed');
  assert.equal(parseChoices(details, { choices: { 1: 'delete', 2: 'delete' }, confirmDelete: true }).error, 'group_without_keeper');
  assert.equal(parseChoices(details, { choices: { 1: 'update' } }).error, 'invalid_choice', 'no changes offered for #1');
  assert.equal(parseChoices(details, { choices: { 4: 'update' }, fields: { 4: [] } }).error, 'no_fields_selected');
  const ok = parseChoices(details, { choices: { 2: 'delete', 4: 'update' }, confirmDelete: true });
  assert.deepEqual(Object.fromEntries(ok.choices), { 1: 'keep', 2: 'delete', 4: 'update' });
  assert.deepEqual(ok.fields.get(4), ['tags']);
});

test('applying deletes to the trash, updates, and skips changed books', async () => {
  const lib = library();
  const client = fakeClient(lib);
  const { card } = await proposeDecisions({ client, libraryId: 'library', items: [
    { id: 1, decision: 'keep', reason: 'k', group: 'dup-1' }, { id: 2, decision: 'delete', reason: 'd', group: 'dup-1' },
    { id: 3, decision: 'delete', reason: 'spam' },
    { id: 4, decision: 'update', reason: 'u', changes: [{ field: 'tags', value: [], evidence: 'rules' }] }] });
  const details = parseDetails(card.details);
  lib[3] = { ...lib[3], last_modified: 'v9' };   // edited after the card was made
  const { choices, fields } = parseChoices(details, { choices: { 2: 'delete', 3: 'delete', 4: 'update' }, confirmDelete: true });
  const outcome = await applyDecisions({ client, details, choices, fields });
  assert.equal(outcome.phase, 'partial');
  assert.deepEqual(outcome.deleted, [2]);
  assert.deepEqual(outcome.updated, [{ id: 4, fields: ['tags'] }]);
  assert.deepEqual(outcome.kept, [1]);
  assert.deepEqual(outcome.skipped, [{ id: 3, reason: 'changed' }]);
  assert.deepEqual(client.deletes, [[2]]);
  assert.ok(lib[3], 'the changed book survives');
});

test('the last copy of a group survives even if the keeper vanished meanwhile', async () => {
  const lib = library();
  const client = fakeClient(lib);
  const { card } = await proposeDecisions({ client, libraryId: 'library', items: [
    { id: 1, decision: 'keep', reason: 'k', group: 'dup-1' }, { id: 2, decision: 'delete', reason: 'd', group: 'dup-1' }] });
  const details = parseDetails(card.details);
  delete lib[1];
  const { choices, fields } = parseChoices(details, { choices: { 1: 'keep', 2: 'delete' }, confirmDelete: true });
  // #1 is "keep" but already gone, so #2 is the last copy.
  const outcome = await applyDecisions({ client, details, choices, fields });
  assert.equal(outcome.deleted.length, 0);
  assert.deepEqual(outcome.skipped, [{ id: 2, reason: 'last_in_group' }]);
});

test('the card kind needs the delete switch and records one decision', async () => {
  const lib = library();
  const client = fakeClient(lib);
  const { card } = await proposeDecisions({ client, libraryId: 'library', items: [{ id: 3, decision: 'delete', reason: 'spam' }] });
  const decisions = {};
  const actionCards = { view: () => ({ decisions }), record: (_a, d) => { decisions[d.cardId] = d; } };
  let deletesOn = false;
  const kind = decisionsKind({ runtime: { allowDeletes: () => deletesOn, allowWrites: () => true, client: () => client }, actionCards });
  const proposal = { cardId: 'c1', details: parseDetails(card.details) };
  const payload = { choices: { 3: 'delete' }, confirmDelete: true };
  assert.deepEqual(await kind.act({ session: {} }, proposal, 'apply', payload), { status: 'refused', reason: 'deletes_disabled' });
  deletesOn = true;
  assert.deepEqual(await kind.act({ session: {} }, proposal, 'apply', { choices: { 3: 'delete' } }), { status: 'refused', reason: 'delete_not_confirmed' });
  const result = await kind.act({ session: {} }, proposal, 'apply', payload);
  assert.equal(result.decision.phase, 'applied');
  assert.deepEqual(result.decision.data.deleted, [3]);
  assert.equal((await kind.act({ session: {} }, proposal, 'apply', payload)).decision, decisions.c1, 'settled cards do not act again');
  assert.equal(client.deletes.length, 1);
});

test('batch proposals plan changes from the same snapshot as the decision rows', async () => {
  const client = fakeClient(library());
  const reads = [];
  const result = await proposeDecisions({
    client: { books: (lib, ids) => { reads.push(ids); return client.books(lib, ids); } },
    libraryId: 'library',
    items: [1, 4].map(id => ({ id, decision: 'update', reason: '修正', changes: [{ field: 'tags', value: ['小说'], evidence: 'rules' }] })),
  });
  assert.deepEqual(reads, [[1, 4]]);
  assert.deepEqual(result.items.map(item => item.changes[0].from), [[], ['免费送书']]);
  assert.equal(client.writes.length, 0);
});
