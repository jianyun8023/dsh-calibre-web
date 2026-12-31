import assert from 'node:assert/strict';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { AGENTS_MD, WORKSPACE_DIR, createLibrarySession } from '../src/infrastructure/library-session.mjs';
import { createEvidenceReader } from '../src/application/book-evidence.mjs';
import { bareAuthor, createCatalog, matchNote } from '../src/application/catalog.mjs';

test('the library Workspace is created once, keeps user edits, and remembers its Session', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'dcw-home-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const created = [];
  const ctx = { get: (name) => name === 'workspaceController' ? { create: async ({ path }) => { created.push(path); return { workspace: { workspaceId: 'ws-1' } }; } } : undefined };
  const saved = process.env.DSH_CALIBRE_WEB_HOME;
  delete process.env.DSH_CALIBRE_WEB_HOME;
  t.after(() => { if (saved !== undefined) process.env.DSH_CALIBRE_WEB_HOME = saved; });
  const s = createLibrarySession(ctx, { home, logger: { error() {} } });
  const info = await s.info();
  assert.deepEqual(info, { workspaceId: 'ws-1', path: await realpath(join(home, 'calibre-web', WORKSPACE_DIR)), sessionId: null });
  assert.equal(await readFile(join(info.path, 'AGENTS.md'), 'utf8'), AGENTS_MD);
  assert.equal(await s.setSession('../x'), false);
  assert.equal(await s.setSession('session-1'), true);
  assert.equal((await s.info()).sessionId, 'session-1');
  // A file the user took over (marker removed) is kept.
  await writeFile(join(info.path, 'AGENTS.md'), '# mine\n');
  const again = createLibrarySession(ctx, { home, logger: { error() {} } });
  await again.info();
  assert.equal(await readFile(join(info.path, 'AGENTS.md'), 'utf8'), '# mine\n');
  assert.equal(created.length, 3);
});

test('book evidence needs an EPUB and reads it in memory once per version', async () => {
  let downloads = 0;
  const raw = { 1: { title: 'T', authors: ['A'], formats: ['EPUB'], last_modified: 'v1', pubdate: '0101-01-01T00:00:00+00:00' }, 2: { title: 'U', formats: ['PDF'] } };
  const client = {
    base: new URL('http://calibre.test/'),
    async books(_l, ids) { return Object.fromEntries(ids.map(id => [String(id), raw[id] ?? null])); },
    async bookFile(libraryId, id, format, limit) {
      downloads++;
      assert.deepEqual([libraryId, id, format, limit], ['library', 1, 'EPUB', 150 * 1024 * 1024]);
      return { status: 'ok', data: Buffer.from([1, 2, 3]) };
    },
  };
  const reader = createEvidenceReader({ client: () => client }, {
    read: () => ({ publication: { title: 'T', date: '0101-01-01T00:00:00+00:00' }, copyright: { found: true, isbn: '9787536692930', text: 'x'.repeat(5000) } }),
  });
  const first = await reader.read('library', 1);
  assert.equal(first.copyrightPage.isbn, '9787536692930');
  assert.equal(first.copyrightPage.text.length, 3000);
  assert.equal(first.opf.date, null, "Calibre's unknown date is dropped");
  assert.equal(first.current.pubdate, null);
  await reader.read('library', 1);
  assert.equal(downloads, 1);
  assert.deepEqual(await reader.read('library', 2), { status: 'no_epub', id: 2, formats: ['PDF'] });
});

test('catalog candidates carry a match note and lookups can be turned off', async () => {
  assert.equal(bareAuthor('[日] 浅仓秋成'), '浅仓秋成');
  assert.equal(bareAuthor('（美）Eric Matthes 著'), 'Eric Matthes');
  const book = { title: '第一步，把理智切碎', authors: ['[日] 浅仓秋成'], isbn: null };
  assert.deepEqual(matchNote(book, { title: '第一步，把理智切碎', authors: ['浅仓秋成'] }), { title: 'same', author: 'same', isbn: 'unknown', likely: true });
  assert.equal(matchNote(book, { title: '把理智切碎', authors: ['别人'] }).likely, false);
  // The ISBN-10 and ISBN-13 of one book match; an invalid ISBN tells nothing.
  const threeBody = { title: '三体', authors: ['刘慈欣'], isbn: '7-5366-9293-5' };
  assert.equal(matchNote(threeBody, { title: '别的书', authors: ['别人'], isbn: '978-7-5366-9293-0' }).isbn, 'same');
  assert.equal(matchNote(threeBody, { title: '三体', isbn: '9787536692930' }).likely, true);
  assert.equal(matchNote({ ...threeBody, isbn: '123' }, { title: '别的书', isbn: '456' }).isbn, 'unknown');
  assert.equal(matchNote(threeBody, { title: '三体', isbn: '9787513364614' }).isbn, 'different');
  const queries = [];
  const douban = { async fetchByIsbn() { return null; }, async search(q) { queries.push(q); return [{ id: '1', title: '第一步，把理智切碎', authors: ['浅仓秋成'] }]; } };
  const runtime = { client: () => ({ books: async () => ({ 7: { title: '第一步，把理智切碎', authors: ['[日] 浅仓秋成'] } }) }) };
  let on = false;
  const catalog = createCatalog(runtime, { enabled: () => on, client: douban });
  assert.deepEqual(await catalog.lookup({ libraryId: 'library', id: 7 }), { status: 'catalog_disabled' });
  on = true;
  const r = await catalog.lookup({ libraryId: 'library', id: 7 });
  assert.deepEqual(queries, ['第一步，把理智切碎 浅仓秋成']);
  assert.equal(r.candidates[0].id, 'catalog:1');
  assert.equal(r.candidates[0].match.likely, true);
  await catalog.lookup({ libraryId: 'library', id: 7 });
  assert.equal(queries.length, 1, 'cached');
  assert.equal((await catalog.lookup({ libraryId: 'library', isbn: '123' })).status, 'invalid_isbn');
});
