import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { createCalibreClient, parseBaseUrl, parseChallenge } from '../src/infrastructure/calibre-client.mjs';

const md5 = (v) => createHash('md5').update(v).digest('hex');

async function digestServer(t, { user = 'reader', pass = 's3cret' } = {}) {
  const nonce = 'abc123';
  const seen = [];
  const server = createServer((req, res) => {
    const auth = req.headers.authorization ?? '';
    seen.push(auth ? auth.split(' ')[0] : 'none');
    const ok = (() => {
      const c = parseChallenge(auth);
      if (!c || c.scheme !== 'digest') return false;
      const p = c.params;
      const ha1 = md5(`${p.username}:${p.realm}:${pass}`);
      const ha2 = md5(`${req.method}:${p.uri}`);
      return p.username === user && p.uri === req.url && p.response === md5(`${ha1}:${nonce}:${p.nc}:${p.cnonce}:${p.qop}:${ha2}`);
    })();
    if (!ok) {
      res.writeHead(401, { 'WWW-Authenticate': `Digest realm="calibre", nonce="${nonce}", qop="auth", algorithm="MD5"` }).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ library_map: { library: 'Books' }, default_library: 'library' }));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  return { base: parseBaseUrl(`http://127.0.0.1:${server.address().port}/`), seen };
}

test('answers a Digest challenge and reuses it', async (t) => {
  const { base, seen } = await digestServer(t);
  const client = createCalibreClient({ base, username: 'reader', password: async () => 's3cret' });
  assert.deepEqual(await client.libraryInfo(), { libraries: { library: 'Books' }, defaultLibrary: 'library' });
  await client.libraryInfo();
  assert.deepEqual(seen, ['none', 'Digest', 'Digest']);
  assert.equal(client.authScheme, 'digest');
});

test('a wrong password reports unauthorized', async (t) => {
  const { base } = await digestServer(t);
  const client = createCalibreClient({ base, username: 'reader', password: async () => 'wrong' });
  await assert.rejects(client.libraryInfo(), { code: 'unauthorized' });
  const missing = createCalibreClient({ base, username: 'reader', password: async () => undefined });
  await assert.rejects(missing.libraryInfo(), { code: 'missing_password' });
});

test('base URLs carry no credentials, query, or odd paths', () => {
  assert.equal(parseBaseUrl('http://h:8080').href, 'http://h:8080/');
  assert.equal(parseBaseUrl('https://h/calibre').href, 'https://h/calibre/');
  for (const bad of ['ftp://h/', 'http://u:p@h/', 'http://h/?x=1', 'http://h/a b/', 'nope']) assert.equal(parseBaseUrl(bad), null, bad);
});

test('requests outside the base URL are refused', async () => {
  const client = createCalibreClient({ base: parseBaseUrl('http://127.0.0.1:9/calibre/') });
  await assert.rejects(client.request(new URL('http://127.0.0.1:9/other')), { code: 'outside' });
});

test('Basic auth is refused over plain HTTP to another host', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="calibre"' } });
  try {
    const client = createCalibreClient({ base: parseBaseUrl('http://calibre.example/'), username: 'u', password: async () => 'p' });
    await assert.rejects(client.libraryInfo(), { code: 'insecure_basic' });
  } finally { globalThis.fetch = realFetch; }
});

test('the user can allow Basic auth over plain HTTP', async () => {
  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (_url, init) => {
    sent.push(init.headers.Authorization);
    return init.headers.Authorization
      ? new Response(JSON.stringify({ library_map: {}, default_library: null }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      : new Response(null, { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="calibre"' } });
  };
  try {
    let allowed = true;
    const client = createCalibreClient({ base: parseBaseUrl('http://calibre.example/'), username: 'u', password: async () => 'p', allowPlainBasic: () => allowed });
    await client.libraryInfo();
    assert.deepEqual(sent, [undefined, 'Basic ' + Buffer.from('u:p').toString('base64')]);
    allowed = false;   // the switch is read per request
    await assert.rejects(client.libraryInfo(), { code: 'insecure_basic' });
  } finally { globalThis.fetch = realFetch; }
});

test('book downloads preserve the base path, enforce size limits and report unavailable files', async t => {
  const client = createCalibreClient({ base: parseBaseUrl('https://example.test/calibre/') });
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('epub'));
  const file = () => client.bookFile('library', 7, 'EPUB', 4);
  assert.deepEqual(await file(), { status: 'ok', data: Buffer.from('epub') });
  assert.equal(fetch.mock.calls[0].arguments[0].pathname, '/calibre/get/EPUB/7/library');
  fetch.mock.mockImplementation(async () => new Response(null, { headers: { 'content-length': '100' } }));
  assert.deepEqual(await file(), { status: 'file_too_large', bytes: 100 });
  fetch.mock.mockImplementation(async () => new Response('large'));
  await assert.rejects(file(), { code: 'too_large' });
  fetch.mock.mockImplementation(async () => new Response(null, { status: 401 }));
  assert.deepEqual(await file(), { status: 'unauthorized' });
  fetch.mock.mockImplementation(async () => new Response(null, { status: 404 }));
  assert.deepEqual(await file(), { status: 'file_unavailable' });
});
