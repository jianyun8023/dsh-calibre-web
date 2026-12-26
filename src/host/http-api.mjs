// Same-origin JSON API for the plugin's browser half (library panel, cards,
// settings), mounted on the DSH web server under API_PREFIX. The server admits
// only authenticated pages and every DSH carrier (Desktop, LAN, mobile
// gateways) forwards these routes; the handlers further admit only the owner.
import { LIBRARY } from '../shared/library.mjs';
import { API_PREFIX, THUMB_WIDTHS } from '../shared/protocol.mjs';
import { deleteBook, editBook } from '../application/edit-book.mjs';

const NAVIGATE_PATH = API_PREFIX + '/navigate';
const EDIT_PATH = API_PREFIX + '/edit';
const SESSION_PATH = API_PREFIX + '/session';
const DELETE_PATH = API_PREFIX + '/delete';
const THUMB_ALIASES = { small: 160, large: 480 };

const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const json = (status, value) => new Response(JSON.stringify(value), { status, headers: HEADERS });

const ids = (text) => {
  const list = (text ?? '').split(',').filter(Boolean).map(Number);
  return list.length > 0 && list.length <= 200 && list.every(n => Number.isSafeInteger(n) && n > 0) ? [...new Set(list)] : null;
};

const STATUS = { not_configured: 409, invalid_base_url: 409, invalid_query: 400, unauthorized: 502, missing_password: 502, insecure_basic: 502 };
const failure = (error) => json(STATUS[error?.code] ?? 502, { error: error?.code ?? 'unreachable' });
const isOwner = (peer) => peer?.principal?.kind === 'owner';

export function createApiResource(runtime, view, queries) {
  return async function resource(request, peer) {
    if (!isOwner(peer)) return json(403, { error: 'owner_only' });
    const url = new URL(request.url, 'http://placeholder');
    if (!url.pathname.startsWith(API_PREFIX + '/')) return json(404, { error: 'not_found' });
    const route = url.pathname.slice(API_PREFIX.length + 1).split('/');
    const q = url.searchParams;
    const signal = request.signal;
    try {
      if (route[0] === 'status' && route.length === 1) return json(200, runtime.status());
      if (route[0] === 'rules' && route.length === 1) return json(200, runtime.rules().catalog());
      if (route[0] === 'libraries' && route.length === 1) {
        const info = await runtime.client().libraryInfo(signal);
        return json(200, { ok: true, ...info, status: runtime.status() });
      }
      if (route[0] === 'view' && route.length === 1) {
        view.seen();
        return json(200, { status: 'ok', view: view.view(), configured: runtime.status().configured });
      }
      if (route[0] === 'page' && route.length === 1) {
        view.seen();
        return json(200, await queries.pageData(signal));
      }
      if (route[0] === 'category' && route.length === 1) {
        const key = q.get('key') ?? '';
        const offset = Math.max(0, Number(q.get('offset')) || 0);
        const num = Math.min(Math.max(Number(q.get('num')) || 100, 1), 200);
        const sort = q.get('sort') === 'name' ? 'name' : 'popularity';
        const page = await queries.categoryPage(key, { offset, num, sort }, signal);
        return page ? json(200, page) : json(404, { error: 'category_not_found' });
      }
      if (route[0] === 'suggest' && route.length === 1) {
        const text = (q.get('q') ?? '').trim().toLowerCase().slice(0, 100);
        if (!text) return json(200, { groups: [] });
        return json(200, await queries.suggest(text, signal));
      }
      if (route[0] === 'books' && route.length === 1) {
        const library = q.get('library') || view.view().libraryId;
        const wanted = ids(q.get('ids'));
        if (!LIBRARY.test(library) || !wanted) return json(400, { error: 'invalid_request' });
        return json(200, await queries.books(library, wanted, signal));
      }
      if (route[0] === 'thumb' && route.length === 3) {
        const [, library, idText] = route;
        const id = Number(idText);
        const width = q.has('w') ? Number(q.get('w')) : THUMB_ALIASES[q.get('size') ?? 'small'];
        if (!LIBRARY.test(library) || !Number.isSafeInteger(id) || id <= 0 || !THUMB_WIDTHS.includes(width)) return json(400, { error: 'invalid_request' });
        const cover = await runtime.client().thumbnail(library, id, width, signal);
        if (!cover) return json(404, { error: 'no_cover' });
        const { type, body } = cover;
        return new Response(body, { status: 200, headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff' } });
      }
      return json(404, { error: 'not_found' });
    } catch (error) {
      if (signal?.aborted) return json(499, { error: 'aborted' });
      return failure(error);
    }
  };
}

async function readJson(req, limit = 64 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('Payload too large'), { code: 'too_large' });
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

const send = (res, status, value) => res.writeHead(status, HEADERS).end(JSON.stringify(value));

/** Shared checks of the JSON POST routes. */
async function postBody(req, res, peer) {
  if (!isOwner(peer)) { send(res, 403, { error: 'owner_only' }); return null; }
  if (req.method !== 'POST') { send(res, 405, { error: 'method_not_allowed' }); return null; }
  if (!req.headers['content-type']?.startsWith('application/json')) { send(res, 415, { error: 'json_required' }); return null; }
  try { return await readJson(req); } catch { send(res, 400, { error: 'invalid_request' }); return null; }
}

/** POST navigate: `{ action, value?, libraryId? }` changes the library view. */
export function createNavigateHandler(view) {
  return async function handler(req, res, peer) {
    const body = await postBody(req, res, peer);
    if (!body) return;
    try {
      const result = await view.navigate(body.action, body.value, { libraryId: typeof body.libraryId === 'string' ? body.libraryId : undefined });
      return send(res, result.status === 'unsupported_action' ? 400 : 200, result);
    } catch (error) {
      return send(res, STATUS[error?.code] ?? 502, { error: error?.code ?? 'unreachable' });
    }
  };
}

/** POST edit: `{ libraryId, bookId, lastModified, changes }` saves the owner's edits while writes are on. */
export function createEditHandler(runtime, view) {
  return async function handler(req, res, peer) {
    const body = await postBody(req, res, peer);
    if (!body) return;
    try {
      const result = await editBook(runtime, view, body);
      if (result.book) return send(res, result.status === 'saved' ? 200 : 409, result);
      const code = { writes_disabled: 403, forbidden: 403, unauthorized: 502, missing_password: 502, insecure_basic: 502, book_not_found: 404 }[result.status] ?? 400;
      return send(res, code, { error: result.status, ...(result.field ? { field: result.field } : {}) });
    } catch (error) {
      return send(res, STATUS[error?.code] ?? 502, { error: error?.code ?? 'unreachable' });
    }
  };
}

/**
 * POST delete: `{ libraryId, bookId }` moves one book the owner chose on its
 * detail page to Calibre's trash, while deletes are on, and closes it in the view.
 */
export function createDeleteHandler(runtime, view) {
  return async function handler(req, res, peer) {
    const body = await postBody(req, res, peer);
    if (!body) return;
    try {
      const result = await deleteBook(runtime, view, body);
      if (result.status === 'deleted') return send(res, 200, result);
      const code = { deletes_disabled: 403, book_not_found: 404, still_present: 502 }[result.status] ?? 400;
      return send(res, code, { error: result.status });
    } catch (error) {
      return send(res, error?.code === 'forbidden' ? 403 : STATUS[error?.code] ?? 502, { error: error?.code ?? 'unreachable' });
    }
  };
}

/** GET session: the library Workspace and its saved Session; POST `{ sessionId }` saves it. */
export function createSessionHandler(librarySession) {
  return async function handler(req, res, peer) {
    if (!isOwner(peer)) return send(res, 403, { error: 'owner_only' });
    try {
      if (req.method === 'GET') return send(res, 200, await librarySession.info());
      const body = await postBody(req, res, peer);
      if (!body) return;
      const saved = await librarySession.setSession(body.sessionId ?? null);
      return send(res, saved ? 200 : 400, saved ? { status: 'ok' } : { error: 'invalid_session' });
    } catch (error) {
      return send(res, 500, { error: 'session_unavailable', message: String(error?.message ?? error).slice(0, 200) });
    }
  };
}

export function registerHttp(ctx, { runtime, view, queries, librarySession }) {
  // Same-origin API for the browser half; the web server admits authenticated pages only.
  ctx.inject(['webServer'], (web) => {
    const server = web.webServer ?? web.reflect.get('webServer');
    web.effect(() => server.register({ kind: 'prefix', path: API_PREFIX, resource: createApiResource(runtime, view, queries) }), 'calibre: api route');
    web.effect(() => server.register({ kind: 'exact', path: NAVIGATE_PATH, handler: createNavigateHandler(view) }), 'calibre: navigate route');
    web.effect(() => server.register({ kind: 'exact', path: EDIT_PATH, handler: createEditHandler(runtime, view) }), 'calibre: edit route');
    web.effect(() => server.register({ kind: 'exact', path: DELETE_PATH, handler: createDeleteHandler(runtime, view) }), 'calibre: delete route');
    web.effect(() => server.register({ kind: 'exact', path: SESSION_PATH, handler: createSessionHandler(librarySession) }), 'calibre: session route');
  });
}
