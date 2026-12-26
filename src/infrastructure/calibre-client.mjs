// Calibre Content Server client used by the Host: one place that knows the
// trusted base URL and, when configured, the account. Supports anonymous
// servers and HTTP Basic or Digest (MD5, qop=auth) accounts.
import { createHash, randomBytes } from 'node:crypto';
import { CalibreError } from '../domain/calibre-error.mjs';

const md5 = (value) => createHash('md5').update(value).digest('hex');

/** Validate and normalize the configured base URL. */
export function parseBaseUrl(value) {
  let base;
  try { base = new URL(value); } catch { return null; }
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) return null;
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  if (!/^\/(?:[A-Za-z0-9_-]+\/)*$/.test(base.pathname)) return null;
  return base;
}

/** Parse one `WWW-Authenticate` value into its scheme and parameters. */
export function parseChallenge(header) {
  if (typeof header !== 'string') return null;
  const match = header.match(/^\s*(Basic|Digest)\b(.*)$/i);
  if (!match) return null;
  const params = {};
  for (const [, key, quoted, bare] of match[2].matchAll(/([A-Za-z-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^,\s]+))/g)) {
    params[key.toLowerCase()] = quoted !== undefined ? quoted.replace(/\\(.)/g, '$1') : bare;
  }
  return { scheme: match[1].toLowerCase(), params };
}

/** Build the Authorization header answering a Digest challenge (RFC 7616, MD5 with qop=auth). */
export function digestAuthorization({ username, password, method, uri, params, nc, cnonce }) {
  const realm = params.realm ?? '';
  const ha1 = md5(`${username}:${realm}:${password}`);
  const ha2 = md5(`${method}:${uri}`);
  const qop = (params.qop ?? '').split(',').map(s => s.trim()).includes('auth') ? 'auth' : undefined;
  const ncText = nc.toString(16).padStart(8, '0');
  const response = qop ? md5(`${ha1}:${params.nonce}:${ncText}:${cnonce}:${qop}:${ha2}`) : md5(`${ha1}:${params.nonce}:${ha2}`);
  const quote = (s) => '"' + String(s).replace(/["\\]/g, '\\$&') + '"';
  const parts = [`username=${quote(username)}`, `realm=${quote(realm)}`, `nonce=${quote(params.nonce)}`, `uri=${quote(uri)}`,
    `response=${quote(response)}`];
  if (params.algorithm) parts.push(`algorithm=${params.algorithm}`);
  if (params.opaque !== undefined) parts.push(`opaque=${quote(params.opaque)}`);
  if (qop) parts.push(`qop=${qop}`, `nc=${ncText}`, `cnonce=${quote(cnonce)}`);
  return 'Digest ' + parts.join(', ');
}

async function readBounded(body, limit) {
  const chunks = []; let count = 0;
  for await (const chunk of body ?? []) {
    count += chunk.length;
    if (count > limit) throw new CalibreError('too_large', 'Calibre response too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * @param {object} options
 * @param {URL} options.base - trusted Content Server base URL.
 * @param {string} [options.username] - account name; empty means anonymous.
 * @param {() => Promise<string|undefined>} [options.password] - resolves the current password per request.
 */
export function createCalibreClient({ base, username = '', password = async () => undefined, allowPlainBasic = () => false }) {
  let challenge = null;
  let nc = 0;

  async function authorization(method, url) {
    if (!username || !challenge) return undefined;
    const secret = await password();
    if (secret === undefined) throw new CalibreError('missing_password', 'Calibre password is not configured');
    if (challenge.scheme === 'basic') {
      // Basic sends the password in the clear; over plain HTTP to another host only when the user allowed it.
      const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(base.hostname);
      if (base.protocol !== 'https:' && !loopback && !allowPlainBasic()) throw new CalibreError('insecure_basic', 'Calibre asked for Basic auth over plain HTTP');
      return 'Basic ' + Buffer.from(`${username}:${secret}`).toString('base64');
    }
    nc += 1;
    return digestAuthorization({ username, password: secret, method, uri: url.pathname + url.search, params: challenge.params,
      nc, cnonce: randomBytes(8).toString('hex') });
  }

  /** Fetch one upstream URL, answering at most one authentication challenge. */
  async function request(url, init = {}) {
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) throw new CalibreError('outside', 'Outside the Calibre base URL');
    const method = init.method ?? 'GET';
    for (let attempt = 0; ; attempt++) {
      const headers = { ...init.headers };
      const auth = await authorization(method, url);
      if (auth) headers.Authorization = auth;
      const response = await fetch(url, { ...init, method, headers, redirect: 'manual' });
      if (response.status !== 401 || attempt > 0 || !username) return response;
      // First 401: learn (or refresh a stale) challenge and retry once.
      const next = parseChallenge(response.headers.get('www-authenticate'));
      await response.body?.cancel();
      if (!next) return new Response(null, { status: 401 });
      challenge = next; nc = 0;
    }
  }

  async function json(path, { query, method = 'GET', body, signal, limit = 8 * 1024 * 1024 } = {}) {
    const url = new URL(path, base);
    for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) url.searchParams.set(key, String(value));
    const response = await request(url, {
      method, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000),
      ...(body !== undefined ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}),
    });
    if (response.status === 401) throw new CalibreError('unauthorized', 'Calibre refused the account', 401);
    if (response.status === 403) {
      const text = (await readBounded(response.body, 64 * 1024)).toString().slice(0, 300);
      throw new CalibreError('forbidden', text || 'Calibre refused the change', 403);
    }
    if (!response.ok) { await response.body?.cancel(); throw new CalibreError('http_' + response.status, 'Calibre answered ' + response.status, response.status); }
    if (!response.headers.get('content-type')?.includes('json')) { await response.body?.cancel(); throw new CalibreError('not_json', 'Calibre did not answer JSON'); }
    return JSON.parse((await readBounded(response.body, limit)).toString());
  }

  const lib = (libraryId) => encodeURIComponent(libraryId);

  return {
    base,
    request,
    async thumbnail(library, id, width, signal) {
      const size = `${width}x${width * 3 / 2}`;
      const upstream = await request(new URL(`get/thumb/${id}/${encodeURIComponent(library)}?sz=${size}`, base),
        { signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]) });
      const type = upstream.headers.get('content-type') ?? '';
      if (!upstream.ok || !/^image\/(?:jpeg|png|webp|gif)$/.test(type.split(';')[0])) {
        await upstream.body?.cancel();
        return null;
      }
      const body = await readBounded(upstream.body, 3 * 1024 * 1024);
      return { type, body };
    },
    async bookFile(libraryId, id, format, limit, signal) {
      const url = new URL(`get/${format}/${id}/${encodeURIComponent(libraryId)}`, base);
      const response = await request(url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(120000)]) : AbortSignal.timeout(120000) });
      if (!response.ok) {
        await response.body?.cancel();
        return { status: response.status === 401 ? 'unauthorized' : 'file_unavailable' };
      }
      const declared = Number(response.headers.get('content-length'));
      if (declared > limit) { await response.body?.cancel(); return { status: 'file_too_large', bytes: declared }; }
      const data = await readBounded(response.body, limit);
      return { status: 'ok', data };
    },
    get authenticated() { return Boolean(username); },
    get authScheme() { return username ? challenge?.scheme ?? 'pending' : 'none'; },
    /** Library ids, display names and the default library. */
    async libraryInfo(signal) {
      const info = await json('ajax/library-info', { signal, limit: 1024 * 1024 });
      return { libraries: info.library_map ?? {}, defaultLibrary: info.default_library ?? null };
    },
    /** One page of book ids matching a Calibre search expression, optionally inside a virtual library. */
    async search(libraryId, { query = '', offset = 0, num = 200, sort = 'id', sortOrder = 'asc', vl = '', signal } = {}) {
      const r = await json('ajax/search/' + lib(libraryId), { signal, limit: 16 * 1024 * 1024,
        query: { query, offset, num, sort, sort_order: sortOrder, ...(vl ? { vl } : {}) } });
      return { total: r.total_num ?? 0, ids: Array.isArray(r.book_ids) ? r.book_ids.filter(Number.isSafeInteger) : [] };
    },
    /** The library's field metadata, sortable fields and virtual libraries. */
    async interfaceInit(libraryId, signal) {
      const r = await json('interface-data/books-init', { signal, query: { library_id: libraryId, num: 1 } });
      return { fieldMetadata: r.field_metadata ?? {}, sortable: r.sortable_fields ?? [], virtualLibraries: r.virtual_libraries ?? {} };
    },
    /** The tag-browser categories: name and the hex key Calibre addresses them by. */
    async categories(libraryId, signal) {
      const list = await json('ajax/categories/' + lib(libraryId), { signal, limit: 1024 * 1024 });
      return (Array.isArray(list) ? list : []).flatMap((c) => {
        const key = typeof c?.url === 'string' ? c.url.split('/')[3] : '';
        return /^[0-9a-f]{2,128}$/.test(key) ? [{ key, name: String(c.name ?? ''), isCategory: c.is_category === true }] : [];
      });
    },
    /** Every distinct value of a field (authors, tags, series, publisher), for suggestions. */
    async fieldNames(libraryId, field, signal) {
      const names = await json('interface-data/field-names/' + encodeURIComponent(field), { signal, limit: 32 * 1024 * 1024, query: { library_id: libraryId } });
      return Array.isArray(names) ? names.filter(n => typeof n === 'string' && n.trim()) : [];
    },
    /** One page of a category's items. */
    async category(libraryId, key, { offset = 0, num = 100, sort = 'popularity', sortOrder = 'desc', signal } = {}) {
      const r = await json(`ajax/category/${key}/${lib(libraryId)}`, { signal, limit: 32 * 1024 * 1024,
        query: { offset, num, sort, sort_order: sortOrder } });
      return {
        total: r.total_num ?? 0,
        items: (Array.isArray(r.items) ? r.items : []).map(i => ({ name: String(i.name ?? ''), count: Number(i.count) || 0,
          rating: Number.isFinite(i.average_rating) ? i.average_rating : null })),
      };
    },
    /** Raw metadata keyed by id; books the account cannot read map to null. */
    async books(libraryId, ids, signal) {
      if (ids.length === 0) return {};
      return json('ajax/books/' + lib(libraryId), { signal, query: { ids: ids.join(','), category_urls: 'false' } });
    },
    /** Move books to the library's trash (Calibre's remove_books, not permanent). */
    async deleteBooks(libraryId, ids, signal) {
      if (!ids.length) return;
      await json(`cdb/delete-books/${ids.join(',')}/${lib(libraryId)}`, { method: 'POST', signal, body: {} });
    },
    /** Write fields of one book; returns Calibre's refreshed metadata of that book. */
    async setFields(libraryId, id, changes, signal) {
      const r = await json(`cdb/set-fields/${id}/${lib(libraryId)}`, { method: 'POST', signal, body: { changes, loaded_book_ids: [id] } });
      return r?.[String(id)] ?? null;
    },
  };
}
