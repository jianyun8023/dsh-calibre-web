import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { createRuntime } from '../src/infrastructure/runtime.mjs';
import { createLibraryQueries } from '../src/application/library-queries.mjs';
import { createLibraryView, FILTER_SCAN_LIMIT } from '../src/application/library-view.mjs';
import { plainText, commentsHtml } from '../src/domain/comments.mjs';
import { API_PREFIX } from '../src/shared/protocol.mjs';
import { createApiResource, createDeleteHandler, createEditHandler, createNavigateHandler } from '../src/host/http-api.mjs';
import { parseChanges } from '../src/application/edit-book.mjs';
import { apply as applyPlugin } from '../src/dsh-plugin.mjs';

const BOOKS = {
  1: { title: 'T', authors: ['A'], tags: ['免费送书'], languages: ['zho'], cover: '/x', comments: '<p>第一段</p><p>二&amp;三<script>x</script></p>',
    series: 'S', series_index: 1, last_modified: '2026-01-01T00:00:00+00:00', identifiers: { isbn: '9787536692930', douban: '123' },
    user_metadata: { '#read': { '#value#': 42 } } },
  2: null,
  3: { title: 'U', authors: ['B'], tags: ['小说'], languages: ['zho'], series: 'S', series_index: 2, last_modified: '2026-01-01T00:00:00+00:00' },
  4: { title: 'Clean Code', authors: ['R'], tags: [], languages: ['eng'] },
  5: { title: 'V', authors: ['A'], tags: ['小说'], languages: ['zho'], publisher: 'P', comments: 'c' },
};
const writes = [];
const deleted = new Set();

async function calibre(t) {
  const seen = [];
  const server = createServer((req, res) => {
    seen.push(req.url);
    const url = new URL(req.url, 'http://x');
    const send = (value) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
    if (url.pathname === '/ajax/library-info') return send({ library_map: { library: 'Books', other: 'Other' }, default_library: 'library' });
    if (url.pathname === '/interface-data/books-init') {
      return send({ sortable_fields: [['timestamp', '日期'], ['sort', '书名'], ['series_index', '丛书编号'], ['pubdate', '出版日期'], ['cover', '有封面']],
        virtual_libraries: { 套装: 'tags:"=boxset"' },
        field_metadata: { '#read': { name: '已读', datatype: 'int', is_custom: true, is_multiple: {} }, '#isbn': { name: 'ISBN', datatype: 'composite', is_custom: true, is_multiple: {} } } });
    }
    if (url.pathname === '/ajax/categories/library') {
      return send([{ name: '最新', url: '/ajax/category/6e6577657374/library', is_category: false },
        { name: '作者', url: '/ajax/category/617574686f7273/library', is_category: true }, { name: '标签', url: '/ajax/category/74616773/library', is_category: true }]);
    }
    if (url.pathname === '/ajax/category/617574686f7273/library') {
      return send({ total_num: 2, items: [{ name: 'A', count: 2, average_rating: 0 }, { name: 'B', count: 1 }] });
    }
    if (url.pathname === '/interface-data/field-names/authors') return send(['A', 'Alice', '刘慈欣', 'Bob']);
    if (url.pathname === '/interface-data/field-names/tags') return send(['小说', '科幻']);
    if (url.pathname.startsWith('/interface-data/field-names/')) return send([]);
    if (url.pathname.startsWith('/cdb/set-fields/')) {
      let body = ''; req.on('data', c => { body += c; }); req.on('end', () => {
        const id = url.pathname.split('/')[3]; const { changes } = JSON.parse(body);
        if (id === '5') return res.writeHead(403).end('The user does not have permission to make changes');
        writes.push([id, changes]);
        BOOKS[id] = { ...BOOKS[id], ...changes, last_modified: '2026-02-02T00:00:00+00:00' };
        send({ [id]: BOOKS[id] });
      });
      return;
    }
    if (url.pathname.startsWith('/ajax/search/')) {
      const query = url.searchParams.get('query') ?? '';
      if (query === 'tags:(') return res.writeHead(500).end('bad');
      // A library bigger than what the verdict filter reads.
      if (query === 'big') return send({ total_num: 99999, book_ids: [1, 3, 5].slice(Number(url.searchParams.get('offset')), Number(url.searchParams.get('offset')) + Number(url.searchParams.get('num'))) });
      const all = query.startsWith('series:') ? [1, 3] : query.startsWith('authors:') ? [5, 1] : query ? [3] : url.searchParams.get('vl') ? [4] : [1, 2, 3, 4, 5];
      const offset = Number(url.searchParams.get('offset')), num = Number(url.searchParams.get('num'));
      return send({ total_num: all.length, book_ids: all.slice(offset, offset + num) });
    }
    if (url.pathname.startsWith('/cdb/delete-books/') && req.method === 'POST') {
      for (const id of url.pathname.split('/')[3].split(',')) deleted.add(id);
      return send({});
    }
    if (url.pathname.startsWith('/ajax/books/')) {
      return send(Object.fromEntries(url.searchParams.get('ids').split(',').map(id => [id, deleted.has(id) ? null : BOOKS[id] ?? null])));
    }
    if (url.pathname === '/get/thumb/1/library') return res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(Buffer.from([0xff, 0xd8]));
    if (url.pathname === '/get/thumb/2/library') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<p>');
    return res.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  return { baseUrl: `http://127.0.0.1:${server.address().port}/`, seen };
}

const volatile = (values) => Object.fromEntries(Object.entries(values).map(([k]) => [k, { get: () => values[k] }]));
function post(handler) {
  return async (body, { peer = owner, method = 'POST', type = 'application/json' } = {}) => {
    const req = Readable.from([Buffer.from(JSON.stringify(body))]);
    Object.assign(req, { method, headers: { 'content-type': type } });
    let status, text = '';
    const res = { writeHead(code) { status = code; return this; }, end(chunk) { text = chunk ?? ''; } };
    await handler(req, res, peer);
    return { status, body: text ? JSON.parse(text) : null };
  };
}
const quiet = { info() {}, error() {} };
const owner = { principal: { kind: 'owner' } };

async function setup(t, values = {}) {
  const { baseUrl, seen } = await calibre(t);
  const config = { baseUrl, libraryId: 'library', username: '', allowWrites: false, ...values };
  const runtime = createRuntime({}, volatile(config), { env: {}, logger: quiet });
  await runtime.refresh();
  const view = createLibraryView(runtime);
  const resource = createApiResource(runtime, view, createLibraryQueries(runtime, view));
  const get = (path, peer = owner) => resource(new Request('http://placeholder' + API_PREFIX + path), peer);
  const navigate = post(createNavigateHandler(view));
  const edit = post(createEditHandler(runtime, view));
  const remove = post(createDeleteHandler(runtime, view));
  return { runtime, view, get, navigate, edit, remove, seen, baseUrl, config };
}

test('runtime follows configuration changes and reports status', async (t) => {
  const { baseUrl } = await calibre(t);
  const values = { baseUrl: '', username: '', allowWrites: false };
  const runtime = createRuntime({}, volatile(values), { env: {}, logger: quiet });
  await runtime.refresh();
  assert.equal(runtime.status().configured, false);
  assert.throws(() => runtime.client(), { code: 'not_configured' });
  values.baseUrl = baseUrl;
  await runtime.refresh();
  const first = runtime.client();
  await runtime.refresh();
  assert.equal(runtime.client(), first, 'unchanged settings keep the client');
  values.username = 'reader';
  await runtime.refresh();
  assert.notEqual(runtime.client(), first);
  assert.equal(runtime.status().account, 'password');
  values.baseUrl = 'ftp://nope/';
  await runtime.refresh();
  assert.equal(runtime.status().error, 'invalid_base_url');
});

test('the API admits only the owner and returns bounded book cards', async (t) => {
  const { get, seen } = await setup(t);
  assert.equal((await get('/status', { principal: { kind: 'liveshare' } })).status, 403);
  assert.equal((await get('/status', null)).status, 403);
  assert.equal((await get('/status')).status, 200);
  const books = await (await get('/books?ids=1,2')).json();
  assert.equal(books.books[0].verdict, 'fix');
  assert.deepEqual(books.books[0].proposedFix, { tags: [] });
  assert.equal(books.books[0].comments, undefined, 'list cards carry no description');
  assert.deepEqual(books.books[1], { id: 2, missing: true });
  assert.equal((await get('/books?ids=1,x')).status, 400);
  assert.equal((await get('/books?ids=1&library=../x')).status, 400);
  assert.deepEqual((await (await get('/libraries')).json()).libraries, { library: 'Books', other: 'Other' });
  assert.equal((await get('/thumb/library/1')).headers.get('content-type'), 'image/jpeg');
  assert.equal((await get('/thumb/library/1?size=huge')).status, 400);
  assert.equal((await get('/thumb/library/1?w=320')).status, 200);
  assert.equal((await get('/thumb/library/1?w=300')).status, 400, 'only the listed widths');
  assert.ok(seen.some(u => u.endsWith('/get/thumb/1/library?sz=320x480')), 'width maps to a 2:3 box');
  assert.equal((await get('/thumb/library/2')).status, 404, 'non-image upstream content is not served');
  assert.equal((await get('/nope')).status, 404);
});

test('the page follows the view; navigation pages, searches, opens and goes back', async (t) => {
  const { get, navigate, seen } = await setup(t);
  let page = await (await get('/page')).json();
  assert.equal(page.total, 5);
  assert.deepEqual(page.books.map(b => b.id), [1, 2, 3, 4, 5]);
  assert.equal(page.view.panelOpen, true, 'a page read marks the panel open');
  assert.equal(page.counts.fix, 1);
  assert.equal(page.detail, null);
  assert.equal(page.calibreUrl.endsWith('/'), true);
  assert.ok(seen.some(u => u.includes('sort=timestamp') && u.includes('sort_order=desc')));

  assert.equal((await navigate({ action: 'size', value: '24' })).body.view.num, 24);
  assert.equal((await navigate({ action: 'next' })).body.status, 'no_next_page');
  assert.equal((await navigate({ action: 'previous' })).body.status, 'no_previous_page');
  assert.equal(page.sorts.some(s => s.field === 'cover'), false, 'cover is not offered as a sort');
  assert.deepEqual(page.virtualLibraries, ['套装']);
  assert.deepEqual(page.categories.map(c => c.field), ['authors', 'tags']);
  assert.deepEqual(page.customColumns.map(c => [c.key, c.editable]), [['#read', true], ['#isbn', false]]);
  assert.equal((await navigate({ action: 'sort', value: 'title.asc' })).body.status, 'unsupported_sort');
  assert.equal((await navigate({ action: 'sort', value: 'sort.asc' })).body.view.sort, 'sort.asc');
  assert.equal((await navigate({ action: 'vl', value: 'nope' })).body.status, 'virtual_library_not_found');
  assert.equal((await navigate({ action: 'vl', value: '套装' })).body.view.vl, '套装');
  assert.deepEqual((await (await get('/page')).json()).books.map(b => b.id), [4]);
  assert.ok(seen.some(u => u.includes('vl=')));
  await navigate({ action: 'vl', value: '' });

  const searched = await navigate({ action: 'search', value: 'tags:小说' });
  assert.equal(searched.body.view.query, 'tags:小说');
  page = await (await get('/page')).json();
  assert.deepEqual(page.books.map(b => b.id), [3]);
  assert.equal((await navigate({ action: 'search', value: 'tags:(' })).status, 400, 'a malformed search keeps the view');
  assert.equal((await (await get('/view')).json()).view.query, 'tags:小说');

  const opened = await navigate({ action: 'detail', value: '1' });
  assert.equal(opened.body.view.bookId, 1);
  page = await (await get('/page')).json();
  assert.equal(page.detail.id, 1);
  assert.equal(page.detail.comments, '第一段\n\n二&三');
  assert.equal(page.detail.points.identity, 20);
  assert.deepEqual(page.detail.identifiers, { isbn: '9787536692930', douban: '123' });
  assert.deepEqual(page.detail.custom.map(c => [c.key, c.value]), [['#read', 42], ['#isbn', null]]);
  assert.deepEqual(page.detail.related.series.map(b => b.id), [3]);
  assert.deepEqual(page.detail.related.author.map(b => b.id), [5]);
  assert.equal((await navigate({ action: 'detail', value: '2' })).body.status, 'book_not_found');

  assert.equal((await navigate({ action: 'back' })).body.view.bookId, null);
  assert.equal((await navigate({ action: 'library', value: 'nope' })).body.status, 'library_not_found');
  assert.equal((await navigate({ action: 'library', value: 'other' })).body.view.libraryId, 'other');
});

test('navigation is owner-only JSON POST', async (t) => {
  const { navigate } = await setup(t);
  assert.equal((await navigate({ action: 'refresh' }, { peer: { principal: { kind: 'liveshare' } } })).status, 403);
  assert.equal((await navigate({ action: 'refresh' }, { method: 'GET' })).status, 405);
  assert.equal((await navigate({ action: 'refresh' }, { type: 'text/plain' })).status, 415);
  assert.equal((await navigate({ action: 'rm' })).status, 400);
  assert.equal((await navigate({ action: 'refresh' })).status, 200);
});

test('descriptions reach the browser as plain text', () => {
  assert.equal(plainText('<p>a<br>b</p><style>x{}</style><p>&lt;i&gt; &#20013;&#x6587;</p><img src=x onerror=alert(1)>'), 'a\nb\n\n<i> 中文');
  assert.equal(commentsHtml('第一段\n续行\n\n<b>二</b> & 三'), '<p>第一段<br>续行</p>\n<p>&lt;b&gt;二&lt;/b&gt; &amp; 三</p>');
  assert.equal(plainText(null), '');
});

test('categories page their items and suggestions match names', async (t) => {
  const { get } = await setup(t);
  const category = await (await get('/category?key=617574686f7273')).json();
  assert.equal(category.field, 'authors');
  assert.deepEqual(category.items.map(i => [i.name, i.count]), [['A', 2], ['B', 1]]);
  assert.equal((await get('/category?key=6e6577657374')).status, 404, 'only tag-browser categories');
  const suggest = await (await get('/suggest?q=a')).json();
  assert.deepEqual(suggest.groups.map(g => [g.field, g.items]), [['authors', ['A', 'Alice']]]);
  assert.deepEqual((await (await get('/suggest?q=')).json()).groups, []);
});

test('verdict filters and selection live in the view', async (t) => {
  const { get, navigate } = await setup(t);
  assert.equal((await navigate({ action: 'filter', value: 'bad' })).body.status, 'unsupported_filter');
  await navigate({ action: 'filter', value: 'problem' });
  let page = await (await get('/page')).json();
  assert.deepEqual(page.books.map(b => [b.id, b.verdict]), [[1, 'fix'], [4, 'delete']]);
  assert.equal(page.total, 2);
  assert.equal(page.filterInfo.limited, false);
  await navigate({ action: 'filter', value: 'ok' });
  assert.deepEqual((await (await get('/page')).json()).books.map(b => b.id), [3, 5]);
  assert.deepEqual((await navigate({ action: 'select', value: 'set:1,3' })).body.view.selected, [1, 3]);
  assert.deepEqual((await navigate({ action: 'select', value: 'add:5' })).body.view.selected, [1, 3, 5]);
  assert.deepEqual((await navigate({ action: 'select', value: 'remove:3' })).body.view.selected, [1, 5]);
  assert.equal((await navigate({ action: 'select', value: 'set:x' })).body.status, 'invalid_selection');
  assert.deepEqual((await navigate({ action: 'select', value: 'clear' })).body.view.selected, []);
});

test('edits need writes on, the loaded version, and valid fields', async (t) => {
  writes.length = 0;
  const { edit, config, get } = await setup(t);
  const base = { libraryId: 'library', bookId: 3, lastModified: '2026-01-01T00:00:00+00:00' };
  assert.equal((await edit({ ...base, changes: { title: 'X' } })).body.error, 'writes_disabled');
  config.allowWrites = true;
  assert.equal((await edit({ ...base, changes: { title: 'X' } }, { peer: { principal: { kind: 'liveshare' } } })).status, 403);
  assert.equal((await edit({ ...base, changes: {} })).body.error, 'no_changes');
  assert.equal((await edit({ ...base, changes: { cover: 'x' } })).body.error, 'field_not_editable');
  assert.equal((await edit({ ...base, changes: { '#isbn': 'x' } })).body.error, 'field_not_editable', 'composite columns are read-only');
  assert.deepEqual((await edit({ ...base, changes: { rating: 9 } })).body, { error: 'invalid_value', field: 'rating' });
  const saved = await edit({ ...base, changes: { title: ' 新书名 ', authors: ['甲', '乙'], rating: 4, pubdate: '2001-02-03', '#read': 7, comments: 'a\n\nb' } });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.book.title, '新书名');
  assert.deepEqual(writes.at(-1)[1], { title: '新书名', authors: ['甲', '乙'], rating: 8, pubdate: '2001-02-03T12:00:00+00:00', '#read': 7, comments: '<p>a</p>\n<p>b</p>' });
  const stale = await edit({ ...base, changes: { title: 'Y' } });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.status, 'conflict');
  assert.equal(stale.body.book.lastModified, '2026-02-02T00:00:00+00:00');
  const refused = await edit({ libraryId: 'library', bookId: 5, lastModified: BOOKS[5].last_modified ?? '', changes: { title: 'Z' } });
  assert.equal(refused.status, 400, 'a book without a version cannot be edited');
  BOOKS[5].last_modified = '2026-01-01T00:00:00+00:00';
  const forbidden = await edit({ libraryId: 'library', bookId: 5, lastModified: '2026-01-01T00:00:00+00:00', changes: { title: 'Z' } });
  assert.deepEqual([forbidden.status, forbidden.body.error], [403, 'forbidden']);
  assert.equal(writes.length, 1);
  assert.ok((await (await get('/view')).json()).view.version > 1);
});

test('change parsing maps form values to Calibre values', () => {
  assert.deepEqual(parseChanges({ languages: ['zho', 'eng'], identifiers: { ISBN: ' 1 ' }, series: '', series_index: 2.5, pubdate: null }).changes,
    { languages: ['zho', 'eng'], identifiers: { isbn: '1' }, series: '', series_index: 2.5, pubdate: null });
  assert.equal(parseChanges({ languages: ['中文'] }).error, 'invalid_value');
  assert.equal(parseChanges({ authors: [] }).error, 'invalid_value');
  assert.equal(parseChanges({ title: '' }).error, 'invalid_value');
});

test('tools: search leaves the panel alone; the page reports the open book and a partial filter', async (t) => {
  const { baseUrl, seen } = await calibre(t);
  const tools = {};
  const ctx = { tools: { register(d) { tools[d.name] = d; return () => {}; } }, on() {}, effect() {}, inject() {}, get() {} };
  applyPlugin(ctx, { baseUrl, libraryId: 'library' });
  const run = async (name, args = {}) => JSON.parse(await tools[name].execute(args, { signal: new AbortController().signal }));
  for (let i = 0; i < 50 && (await run('calibre_current_page')).status !== 'ok'; i++) await new Promise(r => setTimeout(r, 20));

  const before = await run('calibre_current_page');
  const found = await run('calibre_search', { query: 'authors:"=A"', num: 5 });
  assert.equal(found.status, 'ok');
  assert.deepEqual(found.books.map(b => b.id), [5, 1]);
  assert.equal(found.books[1].series, 'S');
  assert.equal(found.note, 'The panel did not change.');
  assert.deepEqual(await run('calibre_current_page'), before, 'searching did not move the panel');
  assert.equal((await run('calibre_search', { query: 'x', sort: 'nope.asc' })).status, 'unsupported_sort');
  assert.equal((await run('calibre_search', { query: 'tags:(' })).status, 'invalid_query');

  await run('calibre_navigate', { action: 'detail', value: '1' });
  const page = await run('calibre_current_page');
  assert.equal(page.openBook.title, 'T');
  assert.deepEqual(page.openBook.shownBelow.map(s => [s.heading, s.books.map(b => b.id)]), [['同丛书', [3]], ['A的其他书', [5]]]);
  assert.ok(seen.some(u => u.startsWith('/ajax/search/library') && u.includes('series')), 'related books come from the same searches as the panel');
  assert.equal(page.filterNote, undefined);

  await run('calibre_navigate', { action: 'list' });
  await run('calibre_navigate', { action: 'search', value: 'big' });
  const filtered = await run('calibre_navigate', { action: 'filter', value: 'problem' });
  assert.equal(filtered.filterOf, 99999);
  assert.match(filtered.filterNote, /^Only the first 3 of 99999 books/);
  assert.ok(FILTER_SCAN_LIMIT >= 3);
});

test('the detail page deletes one book to the trash while deletes are on', async (t) => {
  t.after(() => deleted.clear());
  const { view, navigate, remove, config } = await setup(t, { allowDeletes: false });
  const base = { libraryId: 'library', bookId: 4 };
  assert.equal((await remove(base)).body.error, 'deletes_disabled');
  config.allowDeletes = true;
  assert.equal((await remove(base, { peer: { principal: { kind: 'liveshare' } } })).status, 403, 'owner only');
  assert.equal((await remove({ libraryId: '../x', bookId: 4 })).status, 400);
  await navigate({ action: 'detail', value: '4' });
  await navigate({ action: 'select', value: 'set:4,5' });
  const done = await remove(base);
  assert.deepEqual([done.status, done.body], [200, { status: 'deleted', id: 4, title: 'Clean Code' }]);
  assert.ok(deleted.has('4'));
  assert.equal(view.view().bookId, null, 'the deleted book is closed');
  assert.deepEqual(view.view().selected, [5], 'and unselected');
  await navigate({ action: 'back' });
  assert.equal(view.view().bookId, null, '"back" does not reopen it');
  assert.equal((await remove(base)).status, 404, 'already gone');
});

test('tools and HTTP share one view, and confirming a staged change refreshes both', async t => {
  const { baseUrl, seen } = await calibre(t);
  const original = BOOKS[1];
  const tools = {}, kinds = {}, decisions = {};
  let resource;
  const ctx = {
    on() {},
    inject: (_, run) => run(ctx),
    effect(run) { const dispose = run(); if (typeof dispose === 'function') t.after(dispose); },
    tools: { register(tool) { tools[tool.name] = tool; } },
    webServer: { register(route) { if (route.resource) resource = route.resource; } },
    actionCards: {
      register(kind) { kinds[kind.action] = kind; },
      view: () => ({ decisions }),
      record(_, decision) { decisions[decision.cardId] = decision; },
    },
  };
  t.after(() => { BOOKS[1] = original; });
  const config = { baseUrl, allowWrites: false, catalogLookup: false };
  applyPlugin(ctx, volatile(config));
  const run = async (name, args) => JSON.parse(await tools[name].execute(args, {}));
  const page = async () => (await resource(new Request('http://test' + API_PREFIX + '/page'), owner)).json();
  assert.equal((await run('calibre_catalog_lookup', { id: 1 })).status, 'catalog_disabled');
  await run('calibre_navigate', { action: 'detail', value: '1' });
  const before = await page();
  const { commentsHtml, related, ...detail } = before.detail;
  assert.deepEqual((await run('calibre_get_book', { id: 1 })).book, detail);
  assert.equal(related.series[0].id, 3);
  const audit = await run('calibre_audit_page', { ids: [1] });
  assert.equal(audit.status, 'audited');
  assert.equal(audit.writes, 'disabled');
  const staged = await run('calibre_propose_changes', { id: 1, changes: [{ field: 'tags', value: ['小说'], evidence: 'rules' }] });
  assert.equal(staged.status, 'staged');
  const card = JSON.parse(staged.block.split('\n')[1]);
  const kind = kinds[card.action];
  const parsed = kind.details.safeParse(card.details);
  assert.ok(parsed.success);
  const confirm = () => kind.act({ session: {} }, { cardId: 'one', details: parsed.data }, 'apply', { fields: ['tags'] });
  assert.equal((await confirm()).reason, 'writes_disabled');
  const written = () => seen.filter(path => path.startsWith('/cdb/set-fields/')).length;
  assert.equal(written(), 0);
  config.allowWrites = true;
  assert.equal((await confirm()).decision.phase, 'applied');
  await confirm();
  assert.equal(written(), 1);
  const after = await page();
  assert.ok(after.view.version > before.view.version);
  assert.deepEqual(after.books.find(book => book.id === 1).tags, ['小说']);
  assert.deepEqual((await run('calibre_get_book', { id: 1 })).book.tags, ['小说']);
});
