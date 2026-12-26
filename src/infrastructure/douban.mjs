// Douban book lookup: free-text search and ISBN fetch against book.douban.com,
// with dependency-free HTML parsing. Ported from CalibreMate's DoubanScraper and
// DoubanParser (themselves ports of calibre-api's pkg/douban).
import { isInvalidISBN } from '../domain/quality.mjs';

const SEARCH_URL = 'https://www.douban.com/search';
const ISBN_URL = 'https://book.douban.com/isbn/';
const BASE_URL = 'https://book.douban.com/';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 6.1; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/71.0.3573.0 Safari/537.36';
const BOOK_SEARCH_TYPE = '1001';
const HEADERS = { 'User-Agent': USER_AGENT, Referer: BASE_URL };

const ALLOWED_HOSTS = new Set(['book.douban.com', 'www.douban.com']);
// Anti-bot and login destinations: being sent there means we are blocked.
const BLOCK_HOSTS = new Set(['sec.douban.com', 'accounts.douban.com']);
const BLOCK_PATHS = /^\/(?:misc\/sorry|accounts\/login|passport\/login)/;
const BLOCK_STATUSES = new Set([403, 418, 429]);
const BLOCK_MARKERS = /name=["']captcha-(?:solution|id)["']|<form[^>]+id=["']sec["']|id=["']captcha_image["']|有异常请求从你的\s*IP\s*发出|<title>\s*(?:登录豆瓣|禁止访问|豆瓣\s*-\s*登录跳转页)/i;

const MAX_REDIRECTS = 3;
const MAX_BODY = 3 * 1024 * 1024;
const MAX_TEXT = 2000;
const MAX_FIELD = 300;
const MAX_NAME = 200;
const MAX_ITEMS = 20;
const MAX_COUNT = 10;
const MAX_QUERY = 200;

export class DoubanError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'DoubanError';
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}

// MARK: text helpers

// HTML 4 Latin-1 names (U+00A0..U+00FF in order) plus common punctuation.
const LATIN1 = ('nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute '
  + 'micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil '
  + 'Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute '
  + 'Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute '
  + 'icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml').split(' ');
const ENTITIES = {
  ...Object.fromEntries(LATIN1.map((name, i) => [name, String.fromCharCode(0xa0 + i)])),
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", hellip: '…', mdash: '—', ndash: '–', lsquo: '‘',
  rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009',
};

function decodeEntities(text) {
  return text.replace(/&(?:#[xX]([0-9a-fA-F]{1,6})|#(\d{1,7})|([a-zA-Z][a-zA-Z0-9]{1,31}));/g, (m, hex, dec, name) => {
    if (name) return ENTITIES[name] ?? m;
    const cp = hex ? parseInt(hex, 16) : Number(dec);
    return cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff) ? String.fromCodePoint(cp) : '\ufffd';
  });
}

const collapse = (text) => text.replace(/\s+/g, ' ').trim();

/** Cut to at most `max` UTF-16 units, marking the cut with an ellipsis. */
function cap(text, max) {
  if (text.length <= max) return text;
  let end = max - 1;
  if (/[\ud800-\udbff]/.test(text[end - 1])) end -= 1;
  return text.slice(0, end).trimEnd() + '…';
}

const field = (value, max = MAX_FIELD) => {
  const text = typeof value === 'string' ? collapse(value) : '';
  return text ? cap(text, max) : null;
};

const names = (items) => items.map(v => field(v, MAX_NAME)).filter(Boolean).slice(0, MAX_ITEMS);

// MARK: minimal HTML tree

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW_TEXT = new Set(['script', 'style']);
const RCDATA = new Set(['title', 'textarea']);
const CLOSES_P = new Set(['address', 'article', 'aside', 'blockquote', 'div', 'dl', 'fieldset', 'footer', 'form', 'h1', 'h2',
  'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul']);
const BLOCK = new Set([...CLOSES_P, 'br', 'dd', 'dt', 'td', 'th', 'tr']);
// Unquoted attribute text stops at "<" so a malformed tag fails fast.
const OPEN_TAG = /<([a-zA-Z][\w:-]*)((?:[^<>"']|"[^"]*"|'[^']*')*)>/y;
const CLOSE_TAG = /<\/([a-zA-Z][\w:-]*)[^>]*>/y;
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

function parseAttrs(source) {
  const attrs = Object.create(null);
  for (const [, name, dq, sq, bare] of source.matchAll(ATTR)) {
    const key = name.toLowerCase();
    if (!(key in attrs)) attrs[key] = decodeEntities(dq ?? sq ?? bare ?? '');
  }
  return attrs;
}

/**
 * Build a light element tree. Tolerant like a browser for the cases Douban
 * produces: unclosed <p>/<li>, stray end tags, raw <script>/<style> bodies.
 */
function parseHtml(html) {
  const root = { tag: '#root', attrs: Object.create(null), children: [], parent: null };
  let cur = root;
  const pushText = (raw, decode = true) => {
    if (!raw) return;
    const text = decode ? decodeEntities(raw) : raw;
    const last = cur.children[cur.children.length - 1];
    if (last && last.tag === undefined) last.text += text;
    else cur.children.push({ text, parent: cur });
  };
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) { pushText(html.slice(i)); break; }
    pushText(html.slice(i, lt));
    i = lt;
    const gt = html.indexOf('>', i);
    if (gt < 0) { pushText(html.slice(i)); break; }
    if (html.startsWith('<!--', i)) {
      const end = html.indexOf('-->', i + 4);
      i = end < 0 ? html.length : end + 3;
      continue;
    }
    if (html[i + 1] === '!' || html[i + 1] === '?') { i = gt + 1; continue; }
    CLOSE_TAG.lastIndex = i;
    let m = CLOSE_TAG.exec(html);
    if (m) {
      i = CLOSE_TAG.lastIndex;
      const tag = m[1].toLowerCase();
      for (let n = cur; n !== root; n = n.parent) if (n.tag === tag) { cur = n.parent; break; }
      continue;
    }
    OPEN_TAG.lastIndex = i;
    m = OPEN_TAG.exec(html);
    if (!m) { pushText('<'); i += 1; continue; }
    i = OPEN_TAG.lastIndex;
    const tag = m[1].toLowerCase();
    if (cur.tag === 'p' && CLOSES_P.has(tag)) cur = cur.parent;
    if (tag === 'li' && cur.tag === 'li') cur = cur.parent;
    const node = { tag, attrs: parseAttrs(m[2]), children: [], parent: cur };
    cur.children.push(node);
    if (RAW_TEXT.has(tag) || RCDATA.has(tag)) {
      const end = new RegExp(`</${tag}\\s*>`, 'gi');
      end.lastIndex = i;
      const e = end.exec(html);
      const saved = cur; cur = node;
      pushText(html.slice(i, e ? e.index : html.length), RCDATA.has(tag));
      cur = saved;
      i = e ? end.lastIndex : html.length;
    } else if (!VOID.has(tag) && !m[2].trimEnd().endsWith('/')) {
      cur = node;
    }
  }
  return root;
}

const isElement = (n) => n.tag !== undefined;
const hasClass = (n, name) => (n.attrs.class ?? '').split(/\s+/).includes(name);

/** Elements under `root` in document order matching `pred` (iterative, so deep trees are safe). */
function findAll(root, pred, limit = Infinity) {
  const out = [];
  const stack = [...root.children].reverse();
  while (stack.length) {
    const n = stack.pop();
    if (!isElement(n)) continue;
    if (pred(n)) { out.push(n); if (out.length >= limit) break; }
    for (let k = n.children.length - 1; k >= 0; k--) stack.push(n.children[k]);
  }
  return out;
}

const find = (root, pred) => (root ? findAll(root, pred, 1)[0] ?? null : null);

function ancestor(node, pred, stop = null) {
  for (let n = node.parent; n && n !== stop; n = n.parent) if (pred(n)) return n;
  return null;
}

/** Element text with whitespace collapsed; block boundaries become spaces. */
function textOf(node) {
  if (!node) return '';
  if (!isElement(node)) return collapse(node.text);
  let out = '';
  const stack = [node];
  while (stack.length) {
    const n = stack.pop();
    if (!isElement(n)) { out += n.text; continue; }
    if (RAW_TEXT.has(n.tag)) continue;
    if (BLOCK.has(n.tag)) { out += ' '; stack.push({ text: ' ' }); }
    for (let k = n.children.length - 1; k >= 0; k--) stack.push(n.children[k]);
  }
  return collapse(out);
}

const siblingsAfter = (node) => node.parent.children.slice(node.parent.children.indexOf(node) + 1);
const nextElement = (node) => siblingsAfter(node).find(isElement) ?? null;

// MARK: URL helpers (mirror url.go)

function subjectId(value) {
  if (typeof value !== 'string' || !value) return null;
  let url;
  try { url = new URL(value); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol) || url.hostname !== 'book.douban.com') return null;
  return url.pathname.match(/^\/subject\/(\d{1,12})\/?$/)?.[1] ?? null;
}

const subjectUrl = (id) => `${BASE_URL}subject/${id}/`;

/** Douban search links wrap the real URL in a `url=` query parameter. */
function unwrapLink(href) {
  if (!href) return null;
  try {
    const url = new URL(href, 'https://www.douban.com/');
    return url.searchParams.get('url') || url.href;
  } catch { return null; }
}

const httpUrl = (value) => (typeof value === 'string' && /^https?:\/\/[^\s]+$/i.test(value.trim()) ? cap(value.trim(), 1000) : null);

// MARK: search results

/** Book hits on a www.douban.com search page (`a.nbg` links), deduped, at most 20. */
export function parseSearchResults(html) {
  if (typeof html !== 'string' || !html) return [];
  const root = parseHtml(html);
  const results = [];
  const seen = new Set();
  for (const link of findAll(root, n => n.tag === 'a' && hasClass(n, 'nbg'))) {
    if (results.length >= MAX_ITEMS) break;
    const id = subjectId(unwrapLink(link.attrs.href));
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const block = ancestor(link, n => hasClass(n, 'result'));
    const heading = find(block, n => n.tag === 'h3');
    const title = field(link.attrs.title) ?? field(textOf(find(heading, n => n.tag === 'a')))
      ?? field(find(link, n => n.tag === 'img')?.attrs.alt);
    results.push({ id, url: subjectUrl(id), title });
  }
  return results;
}

// MARK: subject page

/** Names after an author/translator label up to the next <br>, split on `/`. */
function collectNames(span) {
  const parts = [];
  for (const node of siblingsAfter(span)) {
    if (isElement(node) && node.tag === 'br') break;
    const text = isElement(node) ? textOf(node) : node.text.replace(/[:：]/g, ' ');
    parts.push(...text.split('/'));
  }
  return names(parts);
}

/** The value text node right after a label, leading colons stripped. */
function infoText(span) {
  const next = siblingsAfter(span)[0];
  if (!next || isElement(next)) return '';
  return collapse(next.text).replace(/^[:：\s]+/, '');
}

/** `infoText`, else the next element's text (values rendered as links). */
function infoOrNextText(span) {
  const info = infoText(span);
  if (info) return info;
  const next = nextElement(span);
  return next && next.tag !== 'br' && !hasClass(next, 'pl') ? textOf(next) : '';
}

/** Full `.intro` text under a container, skipping the truncated `.short` variant. */
function introText(container) {
  const intro = find(container, n => hasClass(n, 'intro') && !ancestor(n, a => hasClass(a, 'short'), container));
  if (!intro) return null;
  const paragraphs = findAll(intro, n => n.tag === 'p');
  const text = paragraphs.length ? paragraphs.map(textOf).filter(Boolean).join('\n\n') : textOf(intro);
  return text ? cap(text, MAX_TEXT) : null;
}

function authorIntro(root) {
  for (const h2 of findAll(root, n => n.tag === 'h2')) {
    if (!textOf(h2).includes('作者简介')) continue;
    let anchor = h2;
    let next = nextElement(anchor);
    while (!next && anchor.parent?.tag === 'h2') { anchor = anchor.parent; next = nextElement(anchor); }
    const text = next && hasClass(next, 'indent') ? introText(next) : null;
    if (text) return text;
  }
  return null;
}

/** Parse a book subject page; null when it has no title (not a book page). */
export function parseSubjectPage(html, url = null) {
  if (typeof html !== 'string' || !html) return null;
  const root = parseHtml(html);
  const title = field(textOf(find(root, n => n.attrs.property === 'v:itemreviewed')));
  if (!title) return null;

  // Canonical URL + id: share button, then og:url, then the fetched URL.
  const share = find(root, n => hasClass(n, 'bn-sharing') && n.attrs['data-url']);
  const og = find(root, n => n.tag === 'meta' && n.attrs.property === 'og:url');
  const id = subjectId(share?.attrs['data-url']) ?? subjectId(og?.attrs.content) ?? subjectId(url);

  const info = {};
  let authors = [];
  let translators = [];
  const scope = find(root, n => n.attrs.id === 'info') ?? root;
  for (const span of findAll(scope, n => n.tag === 'span' && hasClass(n, 'pl'))) {
    const label = textOf(span);
    if (label.startsWith('作者')) authors = collectNames(span);
    else if (label.startsWith('译者')) translators = collectNames(span);
    else if (label.startsWith('副标题')) info.subtitle = infoText(span);
    else if (label.startsWith('原作名')) info.originalTitle = infoText(span);
    else if (label.startsWith('出版社')) info.publisher = infoOrNextText(span);
    else if (label.startsWith('出品方')) info.producer = infoOrNextText(span);
    else if (label.startsWith('出版年') || label.startsWith('出版时间')) info.pubdate = infoText(span);
    else if (label.startsWith('页数')) info.pages = infoText(span);
    else if (label.startsWith('定价')) info.price = infoText(span);
    else if (label.startsWith('装帧')) info.binding = infoText(span);
    else if (label.startsWith('丛书')) info.series = infoOrNextText(span);
    else if (label.startsWith('ISBN')) info.isbn = infoText(span);
  }

  const average = Number.parseFloat(textOf(find(root, n => n.attrs.property === 'v:average')));
  const votes = Number.parseInt(textOf(find(root, n => n.attrs.property === 'v:votes')), 10);

  // Tags from the inline `criteria = '...'` script variable (`7:` entries).
  const tags = [];
  for (const part of html.match(/criteria = '(.+)'/)?.[1].split('|') ?? []) {
    const tag = part.startsWith('7:') ? field(part.slice(2), MAX_NAME) : null;
    if (tag && !tags.includes(tag) && tags.length < MAX_ITEMS) tags.push(tag);
  }

  const cover = find(root, n => n.tag === 'a' && hasClass(n, 'nbg'));
  return {
    id,
    url: id ? subjectUrl(id) : httpUrl(url),
    title,
    subtitle: field(info.subtitle),
    originalTitle: field(info.originalTitle),
    authors,
    translators,
    publisher: field(info.publisher),
    producer: field(info.producer),
    pubdate: field(info.pubdate),
    pages: field(info.pages),
    price: field(info.price),
    binding: field(info.binding),
    series: field(info.series),
    isbn: field(info.isbn),
    rating: average > 0 && average <= 10 ? average : null,
    ratingCount: Number.isSafeInteger(votes) && votes >= 0 ? votes : null,
    tags,
    summary: introText(find(root, n => n.attrs.id === 'link-report')),
    authorIntro: authorIntro(root),
    cover: httpUrl(cover?.attrs.href),
  };
}

// MARK: networking

const isAllowed = (url) => url.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname) && !url.port && !url.username && !url.password;
const isBlockUrl = (url) => BLOCK_HOSTS.has(url.hostname) || (ALLOWED_HOSTS.has(url.hostname) && BLOCK_PATHS.test(url.pathname));
const looksBlocked = (html) => !/property=["']v:itemreviewed["']/.test(html) && BLOCK_MARKERS.test(html);

// Release an unread body without waiting on it.
function discard(response) {
  response.body?.cancel().catch(() => {});
}

async function readBody(response) {
  const declared = Number(response.headers.get('content-length'));
  if (declared > MAX_BODY) {
    discard(response);
    throw new DoubanError('too_large', 'Douban page exceeds 3 MB');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY) throw new DoubanError('too_large', 'Douban page exceeds 3 MB');
    chunks.push(chunk);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** Normalized ISBN-10/13 (hyphens and spaces stripped, checksum valid), else null. */
function normalizeIsbn(value) {
  if (typeof value !== 'string') return null;
  const digits = value.replace(/[\s-]/g, '').toUpperCase();
  return /^(?:\d{9}[\dX]|\d{13})$/.test(digits) && !isInvalidISBN(digits) ? digits : null;
}

/**
 * @param {object} [options]
 * @param {typeof fetch} [options.fetch] - injected for tests.
 * @param {number} [options.timeoutMs] - deadline for one search or ISBN lookup, redirects and pages included.
 */
export function createDoubanClient({ fetch = globalThis.fetch, timeoutMs = 15000 } = {}) {
  if (typeof fetch !== 'function') throw new TypeError('createDoubanClient needs a fetch function');

  function scope(caller) {
    const deadline = AbortSignal.timeout(timeoutMs);
    return { caller, deadline, signal: caller ? AbortSignal.any([caller, deadline]) : deadline };
  }

  function failure(error, ctx) {
    if (ctx.caller?.aborted) return ctx.caller.reason ?? error;
    if (error instanceof DoubanError) return error;
    if (ctx.deadline.aborted) return new DoubanError('timeout', `Douban did not answer within ${timeoutMs} ms`);
    return new DoubanError('unreachable', 'Douban could not be reached');
  }

  /** GET one page, following up to 3 redirects within Douban; null on 404. */
  async function get(target, ctx) {
    try {
      let url = new URL(target);
      if (!isAllowed(url)) throw new DoubanError('bad_url', 'Only book.douban.com and www.douban.com are requested');
      for (let redirects = 0; ; redirects++) {
        const response = await fetch(url.href, { method: 'GET', headers: HEADERS, redirect: 'manual', signal: ctx.signal });
        const { status } = response;
        const location = status >= 300 && status < 400 ? response.headers.get('location') : null;
        if (location) {
          discard(response);
          let next;
          try { next = new URL(location, url); } catch { throw new DoubanError('bad_redirect', 'Douban sent an invalid redirect'); }
          if (isBlockUrl(next)) throw new DoubanError('blocked', 'Douban redirected to a login or verification page');
          if (!isAllowed(next)) throw new DoubanError('bad_redirect', 'Douban redirected outside its book site');
          if (redirects >= MAX_REDIRECTS) throw new DoubanError('bad_redirect', 'Douban redirected too many times');
          url = next;
          continue;
        }
        if (BLOCK_STATUSES.has(status)) {
          discard(response);
          throw new DoubanError('blocked', `Douban refused the request (HTTP ${status})`, status);
        }
        if (status === 404) { discard(response); return null; }
        if (status < 200 || status >= 300) {
          discard(response);
          throw new DoubanError('http_' + status, `Douban answered HTTP ${status}`, status);
        }
        const html = await readBody(response);
        if (isBlockUrl(url) || looksBlocked(html)) throw new DoubanError('blocked', 'Douban asked for a login or captcha');
        return { url, html };
      }
    } catch (error) {
      throw failure(error, ctx);
    }
  }

  /** A subject page as a book; null when missing or not a subject page. */
  async function loadBook(target, ctx) {
    const page = await get(target, ctx);
    if (!page || !subjectId(page.url.href)) return null;
    return parseSubjectPage(page.html, page.url.href);
  }

  return {
    /** Free-text search (title / author / keyword); loads up to `count` (max 10) book pages concurrently. */
    async search(query, { count = 6, signal } = {}) {
      const text = typeof query === 'string' ? query.trim().slice(0, MAX_QUERY).toWellFormed() : '';
      if (!text) return [];
      const limit = Math.min(MAX_COUNT, Math.max(1, Math.trunc(Number(count)) || 6));
      const ctx = scope(signal);
      const page = await get(`${SEARCH_URL}?cat=${BOOK_SEARCH_TYPE}&q=${encodeURIComponent(text)}`, ctx);
      if (!page) throw new DoubanError('http_404', 'Douban answered HTTP 404', 404);
      const hits = parseSearchResults(page.html).slice(0, limit);
      // Keep search order; drop pages that fail unless every one failed.
      const settled = await Promise.allSettled(hits.map(hit => loadBook(hit.url, ctx)));
      signal?.throwIfAborted();
      const books = settled.flatMap(r => (r.status === 'fulfilled' && r.value ? [r.value] : []));
      const failed = settled.find(r => r.status === 'rejected');
      if (books.length === 0 && failed) throw failed.reason;
      return books;
    },

    /** Look up one book by ISBN-10/13; null when Douban has no such book. */
    async fetchByIsbn(isbn, { signal } = {}) {
      const normalized = normalizeIsbn(isbn);
      if (!normalized) throw new DoubanError('invalid_isbn', 'Not a valid ISBN-10 or ISBN-13');
      return loadBook(`${ISBN_URL}${normalized}/`, scope(signal));
    },
  };
}
