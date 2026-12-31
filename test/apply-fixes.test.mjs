import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyFixesKind } from '../src/host/action-cards.mjs';
import { applyFixes, parseDetails } from '../src/application/apply-fixes.mjs';
import { CalibreError } from '../src/domain/calibre-error.mjs';
import { applyCard } from '../src/host/proposals.mjs';
import { auditEntries, auditLibrary } from '../src/application/audit.mjs';
import { createRules } from '../src/domain/quality.mjs';
import { bookCard } from '../src/application/book-card.mjs';

const raw = (patch = {}) => ({ title: '正常书名', authors: ['某作者'], publisher: '某出版社', tags: ['技术'], languages: ['zho'],
  comments: '简介', formats: ['EPUB'], ...patch });

function fakeClient(library) {
  const writes = [];
  return {
    writes,
    async search(_lib, { query, offset, num }) {
      const ids = Object.keys(library).map(Number).filter(id => !query || library[id].title.includes(query));
      return { total: ids.length, ids: ids.slice(offset, offset + num) };
    },
    async books(_lib, ids) { return Object.fromEntries(ids.map(id => [String(id), library[id] ?? null])); },
    async setFields(_lib, id, changes) {
      if (library[id].locked) throw new CalibreError('forbidden', 'no write permission', 403);
      writes.push([id, changes]);
      library[id] = { ...library[id], ...changes, tags: changes.tags ? [...changes.tags].sort() : library[id].tags };
      return library[id];
    },
  };
}

test('card details are validated', () => {
  assert.ok(parseDetails({ libraryId: 'library', books: [{ id: 1, changes: { tags: [] } }] }));
  for (const bad of [
    null, { libraryId: '../x', books: [{ id: 1, changes: { tags: [] } }] }, { libraryId: 'library', books: [] },
    { libraryId: 'library', books: [{ id: 1, changes: { comments: 'x' } }] },
    { libraryId: 'library', books: [{ id: 1, changes: { title: ' ' } }] },
    { libraryId: 'library', books: [{ id: 1, changes: { tags: [] } }, { id: 1, changes: { tags: ['x'] } }] },
  ]) assert.equal(parseDetails(bad), null);
  // A model copying the card twice-listed a book: the same row is kept once.
  const twice = parseDetails({ libraryId: 'library', books: [{ id: 1, changes: { tags: [], title: 'T' } }, { id: 2, changes: { tags: [] } }, { id: 1, changes: { title: 'T', tags: [] } }] });
  assert.deepEqual(twice.books.map(b => b.id), [1, 2]);
});

test('writes only fixes that still match the card, then reads them back', async () => {
  const library = {
    1: raw({ tags: ['免费送书', '技术'] }),
    2: raw({ publisher: 'www.example.com' }),
    3: raw({ tags: ['汇书网', '小说'] }),
  };
  const client = fakeClient(library);
  const rules = createRules();
  const audit = auditEntries(rules, [1, 2, 3].map(id => ({ id, raw: library[id] })));
  const card = applyCard('library', audit.flagged);
  const details = JSON.parse(card.block.split('\n')[1]).details;
  library[3] = raw({ tags: ['汇书网', '小说', '新标签'] });   // changed after the card was shown
  const outcome = await applyFixes({ client, rules, details });
  assert.equal(outcome.phase, 'partial');
  assert.deepEqual(outcome.applied.sort(), [1, 2]);
  assert.deepEqual(outcome.skipped, [{ id: 3, reason: 'changed' }]);
  assert.deepEqual(library[1].tags, ['技术']);
  assert.equal(library[2].publisher, '');
});

test('a card carries each fix whole, and leaves out fixes too large for it', async () => {
  const many = Array.from({ length: 60 }, (_, i) => '标签' + i);
  const library = {
    1: raw({ tags: ['免费送书', ...many] }),
    2: raw({ tags: ['免费送书', ...Array.from({ length: 120 }, (_, i) => '标签' + i)] }),
  };
  const client = fakeClient(library);
  const rules = createRules();
  const audit = auditEntries(rules, [1, 2].map(id => ({ id, raw: library[id] })));
  const fixes = Object.fromEntries(audit.flagged.map(book => [book.id, book.proposedFix]));
  assert.deepEqual(fixes[1], { tags: many });
  assert.equal(fixes[2], undefined, 'more tags than a card holds');
  const details = parseDetails(JSON.parse(applyCard('library', audit.flagged).block.split('\n')[1]).details);
  assert.deepEqual(details.books.map(b => b.id), [1]);
  const outcome = await applyFixes({ client, rules, details });
  assert.deepEqual(outcome.applied, [1]);
  assert.equal(library[1].tags.length, 60);
});

test('book cards treat Calibre\'s unknown date as no date', () => {
  const unknown = bookCard(1, raw({ pubdate: '0101-01-01T00:00:00+00:00' }), createRules(), { detail: true });
  assert.equal(unknown.year, null);
  assert.equal(unknown.pubdate, null);
  assert.ok(unknown.missingFields.includes('pubdate'));
  const known = bookCard(2, raw({ pubdate: '2008-01-15T00:00:00+00:00' }), createRules(), { detail: true });
  assert.equal(known.year, 2008);
  assert.equal(known.pubdate, '2008-01-15');
  assert.ok(!known.missingFields?.includes('pubdate'));
});

test('a forbidden write stops the remaining books', async () => {
  const library = { 1: raw({ tags: ['免费'], locked: true }), 2: raw({ tags: ['微信'] }) };
  const client = fakeClient(library);
  const details = { libraryId: 'library', books: [{ id: 1, changes: { tags: [] } }, { id: 2, changes: { tags: [] } }] };
  const outcome = await applyFixes({ client, rules: createRules(), details });
  assert.equal(outcome.phase, 'failed');
  assert.equal(outcome.error, 'forbidden');
  assert.deepEqual(outcome.skipped.map(s => s.reason), ['forbidden', 'forbidden']);
  assert.equal(client.writes.length, 0);
});

test('the card kind refuses while writes are off and records its outcome', async () => {
  const library = { 1: raw({ tags: ['免费'] }) };
  const client = fakeClient(library);
  const recorded = [];
  let allow = false;
  const decisions = {};
  const actionCards = { view: () => ({ decisions }), record: (_agent, d) => { recorded.push(d); decisions[d.cardId] = d; } };
  const runtime = { allowWrites: () => allow, client: () => client, rules: () => createRules() };
  const kind = applyFixesKind({ runtime, actionCards });
  const proposal = { cardId: 'c1', details: { libraryId: 'library', books: [{ id: 1, changes: { tags: [] } }] } };
  assert.deepEqual(await kind.act({ session: {} }, proposal, 'apply'), { status: 'refused', reason: 'writes_disabled' });
  allow = true;
  const result = await kind.act({ session: {} }, proposal, 'apply');
  assert.equal(result.status, 'settled');
  assert.equal(result.decision.phase, 'applied');
  assert.deepEqual(result.decision.data.applied, [1]);
  // A settled card does not write again.
  const again = await kind.act({ session: {} }, proposal, 'apply');
  assert.equal(again.decision, decisions.c1);
  assert.equal(client.writes.length, 1);
  assert.equal(recorded.length, 1);
  assert.equal(kind.details.safeParse({}).success, false);
});

test('library audits page through search results and find duplicates', async () => {
  const library = {};
  for (let id = 1; id <= 450; id++) library[id] = raw({ title: '书' + id, isbn: null });
  library[451] = raw({ title: '三体', authors: ['刘慈欣'], isbn: '9787536692930' });
  library[452] = raw({ title: '三体（精校）', authors: ['刘慈欣'], isbn: '9787536692930' });
  library[453] = raw({ title: '某书', authors: ['admin'] });
  const client = fakeClient(library);
  const result = await auditLibrary(client, createRules(), { libraryId: 'library', limit: 1000 });
  assert.equal(result.scope.scanned, 453);
  assert.equal(result.scope.truncated, false);
  assert.equal(result.counts.delete, 1);
  assert.equal(result.duplicateGroups, 1);
  assert.deepEqual(result.duplicates[0], { kind: 'isbn', ids: [451, 452] });
  assert.equal(result.worst[0].id, 453);
  const partial = await auditLibrary(client, createRules(), { libraryId: 'library', limit: 300, query: '书' });
  assert.equal(partial.scope.scanned, 300);
  assert.equal(partial.scope.truncated, true);
});
