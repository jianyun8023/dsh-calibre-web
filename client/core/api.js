import { THUMB_WIDTHS, API_PREFIX } from '../../src/shared/protocol.mjs';

const API = API_PREFIX.slice(1) + '/';
const STATUS_TEXT = {
  not_configured: 'Calibre 尚未配置', invalid_query: '搜索语法有误', no_next_page: '已经是最后一页',
  no_previous_page: '已经是第一页', no_such_page: '没有这一页', no_history: '没有可以返回的页面',
  book_not_found: '书库里没有这本书', invalid_book: '书籍编号无效', library_not_found: '没有这个书库',
  unsupported_sort: '不支持这种排序', unsupported_action: '不支持这个操作', http_401: '登录已失效，请刷新页面',
  invalid_base_url: 'Calibre 地址无效', unauthorized: 'Calibre 账号或密码不正确', missing_password: '没有保存 Calibre 密码',
  book_not_on_page: '这本书不在当前页', book_unreadable: '读不到这本书', invalid_ids: '书籍编号无效',
  unreachable: '连不上 Calibre',
  insecure_basic: 'Calibre 要求在明文 HTTP 上用 Basic 登录。可改用 HTTPS 或 --auth-mode digest，或在设置里允许明文 Basic 登录',
};

const apiUrl = (path) => new URL(API + path, document.baseURI).href;
async function request(path, init) {
  const response = await fetch(apiUrl(path), { credentials: 'same-origin', ...init });
  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, body };
}

function unwrap({ ok, status, body }) {
  if (!ok) throw Object.assign(new Error(body.error || 'HTTP ' + status), { code: body.error || 'http_' + status });
  return body;
}

const api = (path, signal) => request(path, { signal }).then(unwrap);
// The editor also needs the book returned with a 409 conflict.
const submit = (path, body) => request(path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const post = (path, body) => submit(path, body).then(unwrap);

// The browser picks a width from the cover's display size and the screen's pixel density.
const thumbUrl = (libraryId, id, width = 160) => apiUrl(`thumb/${encodeURIComponent(libraryId)}/${id}?w=${width}`);
const thumbProps = (libraryId, id, display) => ({
  src: thumbUrl(libraryId, id),
  srcSet: THUMB_WIDTHS.map(w => `${thumbUrl(libraryId, id, w)} ${w}w`).join(', '),
  // "auto" lets the browser use the lazy image's laid-out width; others fall back to the estimate.
  sizes: `auto, ${display}px`,
});

const statusText = (code) => STATUS_TEXT[code] || code || '';

export { api, thumbProps, statusText, post, submit };
