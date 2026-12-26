import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { apply } from '../src/dsh-plugin.mjs';
import { api, submit, post, thumbProps } from '../client/core/api.js';
import { library } from '../client/core/library-state.js';
import { API_PREFIX, THUMB_WIDTHS } from '../src/shared/protocol.mjs';

test('DSH loads the standalone client and registers matching tools and confirmation cards', async () => {
  const tools = [], actions = [], routes = [], disposers = [];
  const host = {
    tools: { register: tool => tools.push(tool.name) },
    actionCards: { register: kind => actions.push(kind.action) },
    webServer: { register: route => routes.push(route.path) },
    inject: (_, run) => run(host), on() {},
    effect(run) { disposers.push(run()); },
  };
  apply(host, {});
  assert.equal(tools.length, 11);
  assert.equal(actions.length, 3);
  assert.deepEqual(routes, ['', '/navigate', '/edit', '/delete', '/session'].map(path => API_PREFIX + path));

  let module, style;
  const slots = [], bodies = [];
  runInNewContext(readFileSync(new URL('../src/dsh-client.js', import.meta.url), 'utf8'), {
    window: { __ModuleLoader__: { load(value) { module = value; } } },
    document: {
      createElement: () => ({ dataset: {}, remove() { style = null; } }),
      head: { append(element) { style = element; } },
    },
  });
  assert.equal(module.id, 'dsh-calibre-web');
  const plugin = module.factory(name => {
    if (name === 'react') return {};
    throw new Error('Optional primitives unavailable');
  });
  const client = {
    slots: {
      inject(_, run) {
        const result = run();
        if (result?.next) Array.from(result);
      },
      register(slot) { slots.push(slot); },
    },
    inject: (_, run) => run(client),
    actionCards: { register: kind => bodies.push(kind.action) },
    locale: { register() {} }, shortcuts: { register() {} },
    effect: host.effect,
  };
  plugin.apply(client);
  assert.match(style.textContent, /\.dsh-calibre-panel/);
  assert.ok(slots.some(s => s.name === 'main' && s.key === 'dsh-calibre-web.library'));
  assert.ok(slots.some(s => s.name === 'settings.section' && s.id === 'calibre-library'));
  assert.deepEqual(slots.filter(s => s.name === 'tool.call.toolview').map(s => s.key).sort(), tools.sort());
  assert.deepEqual(bodies.sort(), actions.sort());
  for (const dispose of disposers.reverse()) if (typeof dispose === 'function') await dispose();
  assert.equal(style, null);
});

test('client preserves gateway paths, edit conflicts and structured request failures', async t => {
  globalThis.document = { baseURI: 'https://example.test/gateway/' };
  t.after(() => { delete globalThis.document; });
  const root = 'https://example.test/gateway' + API_PREFIX;
  const conflict = { status: 'conflict', book: { id: 2, title: 'Latest' } };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(conflict, { status: 409 }));
  const edit = { bookId: 2, changes: { title: 'Draft' } };
  assert.deepEqual(await submit('edit', edit), { ok: false, status: 409, body: conflict });
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, root + '/edit');
  assert.equal(options.credentials, 'same-origin');
  assert.deepEqual(JSON.parse(options.body), edit);
  fetch.mock.mockImplementation(async () => Response.json({ error: 'owner_only' }, { status: 403 }));
  await assert.rejects(post('navigate', {}), { code: 'owner_only' });
  await assert.rejects(api('page'), { code: 'owner_only' });
  assert.equal(thumbProps('test', 2, 160).srcSet, THUMB_WIDTHS.map(w => root + '/thumb/test/2?w=' + w + ' ' + w + 'w').join(', '));
});

test('selection updates the shared view without refetching or discarding the page', async t => {
  globalThis.document = { baseURI: 'https://example.test/' };
  t.after(() => { delete globalThis.document; });
  const page = { view: { version: 1, selected: [] }, books: [{ id: 1 }] };
  const view = { version: 2, selected: [1] };
  const fetch = t.mock.method(globalThis, 'fetch', async url =>
    Response.json(url.endsWith('/page') ? page : { status: 'ok', view }));
  await library.reload();
  await library.navigate('select', 'set:1');
  assert.equal(fetch.mock.callCount(), 2);
  const snapshot = library.store.getSnapshot();
  assert.deepEqual(snapshot.page, { ...page, view });
  assert.equal(snapshot.view, snapshot.page.view);
  assert.equal(snapshot.busy, false);
});
