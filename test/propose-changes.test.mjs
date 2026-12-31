import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CalibreError } from '../src/domain/calibre-error.mjs';
import { updateMetadataKind } from '../src/host/action-cards.mjs';
import { proposeChanges } from '../src/host/proposals.mjs';
import { applyChanges, parseDetails } from '../src/application/propose-changes.mjs';

function fakeClient(library) {
  const writes = [];
  return {
    writes,
    async books(_lib, ids) { return Object.fromEntries(ids.map(id => [String(id), library[id] ?? null])); },
    async setFields(_lib, id, changes) {
      if (library[id].locked) throw new CalibreError('forbidden', 'no', 403);
      writes.push(changes);
      const next = { ...library[id] };
      for (const [k, v] of Object.entries(changes)) {
        if (k === 'series_index') next.series_index = v;
        else if (k === 'comments') next.comments = v;
        else next[k] = v;
      }
      library[id] = next;
      return next;
    },
  };
}

const book = () => ({ title: '第一步，把理智切碎', authors: ['[日] 浅仓秋成'], publisher: '新星出版社', tags: [], languages: ['zho'],
  identifiers: {}, pubdate: '2026-10-14T00:00:00+00:00', comments: '', series: null, series_index: 1, last_modified: 'v1' });

test('a proposal drops no-ops, needs evidence, and ticks completions only', async () => {
  const client = fakeClient({ 1: book() });
  const base = { client, libraryId: 'library', bookId: 1 };
  assert.equal((await proposeChanges({ ...base, changes: [{ field: 'cover', value: 'x', evidence: 'opf' }] })).status, 'unsupported_field');
  assert.equal((await proposeChanges({ ...base, changes: [{ field: 'isbn', value: '9787513364615', evidence: 'copyrightPage' }] })).status, 'invalid_value', 'bad checksum');
  assert.equal((await proposeChanges({ ...base, changes: [{ field: 'tags', value: ['推理'] }] })).status, 'evidence_required');
  assert.equal((await proposeChanges({ ...base, changes: [{ field: 'publisher', value: '新星出版社', evidence: 'copyrightPage' }] })).status, 'nothing_to_change');
  assert.equal((await proposeChanges({ ...base, changes: [{ field: 'seriesIndex', value: 2, evidence: 'opf' }] })).status, 'series_required');
  const r = await proposeChanges({ ...base, summary: '补全 ISBN 和标签', changes: [
    { field: 'isbn', value: '978-7-5133-6461-4', evidence: 'copyrightPage', reason: '版权页 ISBN' },
    { field: 'tags', value: ['推理', '日本文学'], evidence: 'catalog:38494106' },
    { field: 'title', value: '第一步，把理智切碎（精装）', evidence: 'catalog:38494106' },
    { field: 'publisher', value: '新星出版社', evidence: 'copyrightPage' },
  ] });
  assert.equal(r.card.action, 'calibre.update-metadata');
  assert.deepEqual(r.changes.map(c => [c.field, c.selected]), [['isbn', true], ['tags', true], ['title', false]]);
  assert.equal(r.changes[0].to, '9787513364614');
  assert.ok(parseDetails(r.card.details));
});

test('a repeated field is kept once only when written the same, as the browser checks it', () => {
  const card = (...values) => ({ libraryId: 'library', bookId: 1, changes: values.map(to => ({ field: 'isbn', from: '', to })) });
  assert.deepEqual(parseDetails(card('978-7-5133-6461-4', '978-7-5133-6461-4')).changes.map(c => c.to), ['9787513364614']);
  assert.equal(parseDetails(card('978-7-5133-6461-4', '9787513364614')), null);
});

test('applying writes only ticked, unchanged fields and reads them back', async () => {
  const library = { 1: book() };
  const client = fakeClient(library);
  const { card } = await proposeChanges({ client, libraryId: 'library', bookId: 1, changes: [
    { field: 'isbn', value: '9787513364614', evidence: 'copyrightPage' },
    { field: 'tags', value: ['推理'], evidence: 'catalog:1' },
    { field: 'pubdate', value: '2024', evidence: 'copyrightPage' },
    { field: 'comments', value: '第一段\n\n第二段', evidence: 'catalog:1' },
  ] });
  const details = parseDetails(card.details);
  library[1] = { ...library[1], tags: ['别人加的'] };   // changed after the card was shown
  const outcome = await applyChanges({ client, details, fields: ['isbn', 'tags', 'pubdate', 'comments'] });
  assert.equal(outcome.phase, 'partial');
  assert.deepEqual(outcome.applied.sort(), ['comments', 'isbn', 'pubdate']);
  assert.deepEqual(outcome.skipped, [{ field: 'tags', reason: 'changed' }]);
  assert.deepEqual(client.writes[0], { identifiers: { isbn: '9787513364614' }, pubdate: '2024-01-15T12:00:00+00:00', comments: '<p>第一段</p>\n<p>第二段</p>' });
});

test('the card kind needs writes on and records one decision', async () => {
  const library = { 1: book() };
  const client = fakeClient(library);
  const { card } = await proposeChanges({ client, libraryId: 'library', bookId: 1, changes: [{ field: 'tags', value: ['推理'], evidence: 'catalog:1' }] });
  const decisions = {};
  const actionCards = { view: () => ({ decisions }), record: (_a, d) => { decisions[d.cardId] = d; } };
  let allow = false;
  let written = 0;
  const kind = updateMetadataKind({ runtime: { allowWrites: () => allow, client: () => client }, actionCards, onWritten: () => { written++; } });
  const proposal = { cardId: 'c1', details: parseDetails(card.details) };
  assert.deepEqual(await kind.act({ session: {} }, proposal, 'apply', { fields: ['tags'] }), { status: 'refused', reason: 'writes_disabled' });
  allow = true;
  assert.deepEqual(await kind.act({ session: {} }, proposal, 'apply', { fields: ['cover'] }), { status: 'refused', reason: 'nothing_selected' });
  const result = await kind.act({ session: {} }, proposal, 'apply', { fields: ['tags'] });
  assert.equal(result.decision.phase, 'applied');
  assert.deepEqual(library[1].tags, ['推理']);
  assert.equal(written, 1);
  assert.equal((await kind.act({ session: {} }, proposal, 'apply', { fields: ['tags'] })).decision, decisions.c1, 'settled cards do not write again');
  assert.equal(client.writes.length, 1);
});

test('replacing a placeholder author counts as a completion', async () => {
  const client = fakeClient({ 1: { ...book(), authors: ['未知'] }, 2: { ...book(), authors: ['Unknown', '未知'] } });
  for (const id of [1, 2]) {
    const r = await proposeChanges({ client, libraryId: 'library', bookId: id, changes: [{ field: 'authors', value: ['尚卡尔·韦丹塔姆'], evidence: 'catalog:36325481' }] });
    assert.equal(r.changes[0].selected, true);
  }
});
