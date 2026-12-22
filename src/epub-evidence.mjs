// Reads publication metadata and the copyright page (版权页) out of EPUB bytes,
// fully in memory and without dependencies. Port of CalibreMate's
// EPUBMetadataReader (Swift), with its own bounded ZIP reader.
import { inflateRawSync } from 'node:zlib';

const MB = 1024 * 1024;
const DEFAULT_MAX_ENTRY_BYTES = 20 * MB;
const DEFAULT_MAX_TOTAL_BYTES = 60 * MB;
const TEXT_LIMIT = 3000;
const SPINE_FALLBACK_LIMIT = 10;
const COPYRIGHT_KEYWORDS = ['版权', '版權', '版权信息', '版权页', 'copyright'];

function evidenceError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

const notZip = (message) => evidenceError('not_zip', message);
const tooLarge = (message) => evidenceError('too_large', message);
const nonEmpty = (value) => {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed || null;
};

// ---------------------------------------------------------------------------
// ZIP

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(bytes) {
  let crc = -1;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

const u64 = (buf, offset) => Number(buf.readBigUInt64LE(offset));

function toBuffer(input) {
  if (Buffer.isBuffer(input)) return input;
  if (input instanceof ArrayBuffer) return Buffer.from(input);
  if (ArrayBuffer.isView(input)) return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  throw notZip('Expected EPUB bytes (Buffer, Uint8Array or ArrayBuffer)');
}

function findEndOfCentralDirectory(buf) {
  const last = buf.length - 22;
  for (let p = last; p >= 0 && p >= last - 0xffff; p--) {
    if (buf.readUInt32LE(p) === 0x06054b50 && p + 22 + buf.readUInt16LE(p + 20) <= buf.length) return p;
  }
  throw notZip('Not a ZIP archive: end of central directory not found');
}

// Fill 0xFFFFFFFF placeholders from the ZIP64 extended-information extra field.
function applyZip64Extra(buf, start, end, entry) {
  const keys = ['size', 'compressedSize', 'localOffset'].filter((key) => entry[key] === 0xffffffff);
  if (!keys.length) return;
  for (let p = start; p + 4 <= end;) {
    const id = buf.readUInt16LE(p);
    const length = buf.readUInt16LE(p + 2);
    p += 4;
    if (id === 0x0001) {
      let q = p;
      for (const key of keys) {
        if (q + 8 > Math.min(p + length, end)) break;
        entry[key] = u64(buf, q);
        q += 8;
      }
      return;
    }
    p += length;
  }
}

function openZip(buf, { maxEntryBytes, maxTotalBytes }) {
  const eocd = findEndOfCentralDirectory(buf);
  if (buf.readUInt16LE(eocd + 4) !== 0 || buf.readUInt16LE(eocd + 6) !== 0) throw notZip('Multi-disk ZIP archives are not supported');
  let count = buf.readUInt16LE(eocd + 10);
  let size = buf.readUInt32LE(eocd + 12);
  let offset = buf.readUInt32LE(eocd + 16);
  if (eocd >= 20 && buf.readUInt32LE(eocd - 20) === 0x07064b50) {
    const record = u64(buf, eocd - 12);
    if (record + 56 > eocd - 20 || buf.readUInt32LE(record) !== 0x06064b50) throw notZip('Corrupt ZIP64 end of central directory');
    count = u64(buf, record + 32);
    size = u64(buf, record + 40);
    offset = u64(buf, record + 48);
  }
  const end = offset + size;
  if (end > buf.length) throw notZip('Central directory is out of bounds');

  // Entry names are only lookup keys; nothing is ever written to disk.
  const exact = new Map();
  const folded = new Map();
  let p = offset;
  for (let i = 0; i < count; i++) {
    if (p + 46 > end || buf.readUInt32LE(p) !== 0x02014b50) throw notZip('Corrupt central directory');
    const nameEnd = p + 46 + buf.readUInt16LE(p + 28);
    const extraEnd = nameEnd + buf.readUInt16LE(p + 30);
    const next = extraEnd + buf.readUInt16LE(p + 32);
    if (next > end) throw notZip('Corrupt central directory');
    const entry = {
      flags: buf.readUInt16LE(p + 8),
      method: buf.readUInt16LE(p + 10),
      crc: buf.readUInt32LE(p + 16),
      compressedSize: buf.readUInt32LE(p + 20),
      size: buf.readUInt32LE(p + 24),
      localOffset: buf.readUInt32LE(p + 42),
    };
    applyZip64Extra(buf, nameEnd, extraEnd, entry);
    const name = buf.toString('utf8', p + 46, nameEnd);
    p = next;
    const key = normalizePath(name.replace(/\\/g, '/'));
    if (!key || name.endsWith('/') || exact.has(key)) continue;
    exact.set(key, entry);
    if (!folded.has(key.toLowerCase())) folded.set(key.toLowerCase(), entry);
  }

  let remaining = maxTotalBytes;
  return {
    /** Entry bytes by path (exact, then case-insensitive), or null when absent. */
    read(path) {
      const entry = exact.get(path) ?? folded.get(path.toLowerCase());
      if (!entry) return null;
      const data = extractEntry(buf, entry, path, maxEntryBytes, remaining);
      remaining -= data.length;
      return data;
    },
  };
}

function extractEntry(buf, entry, path, entryLimit, remaining) {
  if (entry.size > entryLimit) throw tooLarge(`${path} exceeds the per-entry size limit`);
  if (entry.size > remaining) throw tooLarge('EPUB exceeds the total extraction size limit');
  const limit = Math.min(entryLimit, remaining);
  const overLimit = () => tooLarge(limit === entryLimit
    ? `${path} exceeds the per-entry size limit`
    : 'EPUB exceeds the total extraction size limit');
  if (entry.flags & 1) throw notZip(`${path} is encrypted`);
  const local = entry.localOffset;
  if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw notZip(`Corrupt local header for ${path}`);
  const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
  if (start + entry.compressedSize > buf.length) throw notZip(`Truncated entry ${path}`);
  const raw = buf.subarray(start, start + entry.compressedSize);
  let data;
  if (entry.method === 0) {
    if (raw.length > limit) throw overLimit();
    data = raw;
  } else if (entry.method === 8) {
    try {
      // maxOutputLength bounds real output even when the header under-reports it.
      data = inflateRawSync(raw, { maxOutputLength: Math.max(1, limit) });
    } catch (error) {
      if (error?.code === 'ERR_BUFFER_TOO_LARGE') throw overLimit();
      throw notZip(`Cannot inflate ${path}: ${error?.message ?? error}`);
    }
    if (data.length > limit) throw overLimit();
  } else {
    throw notZip(`Unsupported compression method ${entry.method} for ${path}`);
  }
  if (data.length !== entry.size || crc32(data) !== entry.crc) throw notZip(`Corrupt entry ${path}`);
  return data;
}

// ---------------------------------------------------------------------------
// Paths

function normalizePath(path) {
  const parts = [];
  for (const part of path.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
}

const dirname = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/** Resolve an href (fragment dropped, percent-decoded) against an archive directory. */
function resolveHref(base, href) {
  const anchorless = href.split('#')[0];
  let decoded = anchorless;
  try { decoded = decodeURIComponent(anchorless); } catch { /* keep raw */ }
  return normalizePath(base ? `${base}/${decoded}` : decoded);
}

// ---------------------------------------------------------------------------
// Text decoding and markup

function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { /* not UTF-8 */ }
  // Honor a declared legacy charset (e.g. GBK) only when the bytes are not valid UTF-8.
  const head = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(bytes.length, 1024)).toString('latin1');
  const label = /\bencoding\s*=\s*["']([\w.:-]+)["']/i.exec(head)?.[1] ?? /\bcharset\s*=\s*["']?([\w.:-]+)/i.exec(head)?.[1];
  if (label) {
    try { return new TextDecoder(label).decode(bytes); } catch { /* unknown label */ }
  }
  return new TextDecoder('utf-8').decode(bytes);
}

const NAMED_ENTITIES = new Map(Object.entries({
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
  copy: '©', reg: '®', trade: '™', middot: '·', bull: '•', hellip: '…',
  mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  laquo: '«', raquo: '»', yen: '¥', times: '×', deg: '°', sect: '§',
  ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009',
}));

function decodeEntities(text) {
  if (!text.includes('&')) return text;
  return text.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]{1,31}));/g, (match, dec, hex, name) => {
    if (name) return NAMED_ENTITIES.get(name) ?? match;
    const code = dec ? Number.parseInt(dec, 10) : Number.parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : '\ufffd';
  });
}

const skipPast = (source, token, from) => {
  const index = source.indexOf(token, from);
  return index < 0 ? source.length : index + token.length;
};

function skipDeclaration(source, lt) {
  if (source[lt + 1] === '?') return skipPast(source, '?>', lt + 2);
  // <!DOCTYPE ...> may carry an internal subset in brackets.
  let depth = 0;
  for (let j = lt + 2; j < source.length; j++) {
    const c = source[j];
    if (c === '[') depth++;
    else if (c === ']') depth = Math.max(0, depth - 1);
    else if (c === '>' && depth === 0) return j + 1;
  }
  return source.length;
}

// Index of the tag's closing '>', honoring quoted attribute values (bounded scan).
function tagEnd(source, lt) {
  let quote = '';
  const stop = Math.min(source.length, lt + 8192);
  for (let j = lt + 1; j < stop; j++) {
    const c = source[j];
    if (quote) { if (c === quote) quote = ''; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === '>') return j;
  }
  const plain = source.indexOf('>', lt);
  return plain < 0 ? source.length : plain;
}

const ATTRIBUTE = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

function parseAttributes(text) {
  const attrs = new Map();
  for (const [, name, double, single, bare] of text.matchAll(ATTRIBUTE)) {
    const key = name.toLowerCase();
    if (!attrs.has(key)) attrs.set(key, decodeEntities(double ?? single ?? bare ?? ''));
  }
  return attrs;
}

/** Tolerant XML/XHTML tree builder: lowercased names, `local` strips any namespace prefix. */
function parseMarkup(source) {
  const root = { name: '', local: '', attrs: new Map(), children: [] };
  const stack = [root];
  const pushText = (text) => { if (text) stack[stack.length - 1].children.push(text); };
  let i = 0;
  while (i < source.length) {
    const lt = source.indexOf('<', i);
    if (lt < 0) { pushText(decodeEntities(source.slice(i))); break; }
    pushText(decodeEntities(source.slice(i, lt)));
    const next = source[lt + 1] ?? '';
    if (source.startsWith('<!--', lt)) {
      i = skipPast(source, '-->', lt + 4);
    } else if (source.startsWith('<![CDATA[', lt)) {
      const close = source.indexOf(']]>', lt + 9);
      pushText(source.slice(lt + 9, close < 0 ? source.length : close));
      i = close < 0 ? source.length : close + 3;
    } else if (next === '?' || next === '!') {
      i = skipDeclaration(source, lt);
    } else if (next === '/') {
      const close = tagEnd(source, lt);
      const name = source.slice(lt + 2, close).trim().toLowerCase();
      // Pop to the matching open element; stray end tags are ignored.
      const index = stack.findLastIndex((node) => node.name === name);
      if (index > 0) stack.length = index;
      i = close + 1;
    } else if (/[A-Za-z_]/.test(next)) {
      const close = tagEnd(source, lt);
      const body = source.slice(lt + 1, close);
      const rawName = /^[^\s/>]+/.exec(body)[0];
      const name = rawName.toLowerCase();
      const node = { name, local: name.slice(name.lastIndexOf(':') + 1), attrs: parseAttributes(body.slice(rawName.length)), children: [] };
      stack[stack.length - 1].children.push(node);
      if (!body.endsWith('/')) stack.push(node);
      i = close + 1;
    } else {
      pushText('<');
      i = lt + 1;
    }
  }
  return root;
}

/** All descendant elements with the given local name, in document order. */
function descendants(node, local) {
  const wanted = local.toLowerCase();
  const found = [];
  const pending = node.children.slice().reverse();
  while (pending.length) {
    const current = pending.pop();
    if (typeof current === 'string') continue;
    if (current.local === wanted) found.push(current);
    for (let k = current.children.length - 1; k >= 0; k--) pending.push(current.children[k]);
  }
  return found;
}

function children(node, local) {
  const wanted = local.toLowerCase();
  return node.children.filter((child) => typeof child !== 'string' && child.local === wanted);
}

/** First non-empty attribute among `names`; unprefixed names also match `prefix:name`. */
function attr(node, ...names) {
  for (const name of names) {
    const value = nonEmpty(node.attrs.get(name));
    if (value) return value;
  }
  for (const name of names) {
    if (name.includes(':')) continue;
    for (const [key, value] of node.attrs) {
      if (key.endsWith(`:${name}`) && nonEmpty(value)) return nonEmpty(value);
    }
  }
  return null;
}

/** Whitespace-collapsed descendant text, or null when empty. */
function textOf(node) {
  if (!node) return null;
  let out = '';
  const pending = [node];
  while (pending.length) {
    const current = pending.pop();
    if (typeof current === 'string') { out += current; continue; }
    for (let k = current.children.length - 1; k >= 0; k--) pending.push(current.children[k]);
  }
  return nonEmpty(out.replace(/\s+/g, ' '));
}

const BLOCK_TAG = /<\/?(?:div|p|br|hr|h[1-6]|li|ul|ol|dl|dt|dd|tr|td|th|table|caption|blockquote|pre|form|header|footer|nav|section|article|aside|main|figure|figcaption|address|center)(?=[\s/>])[^>]*>/gi;

/** Flatten HTML to plain text, keeping block-level line breaks. */
export function htmlToText(html) {
  const stripped = String(html)
    .replace(/\r\n?/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*(?<!\/)>[\s\S]*?<\/script\s*>|<style\b[^>]*(?<!\/)>[\s\S]*?<\/style\s*>/gi, '')
    .replace(BLOCK_TAG, '\n')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(stripped)
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

// ---------------------------------------------------------------------------
// OPF

function opfPathFromContainer(bytes) {
  const rootfile = descendants(parseMarkup(decodeText(bytes)), 'rootfile')[0];
  const path = rootfile && attr(rootfile, 'full-path');
  return path ? normalizePath(path) || null : null;
}

function normalizeIsbn(raw) {
  const cleaned = raw
    .replace(/[０-９Ｘｘ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .toUpperCase()
    .replace(/[^0-9X]/g, '');
  return cleaned.length === 10 || cleaned.length === 13 ? cleaned : null;
}

function opfIsbn(identifiers) {
  for (const element of identifiers) {
    const raw = textOf(element) ?? '';
    const scheme = attr(element, 'opf:scheme', 'scheme');
    const labeled = scheme?.toLowerCase() === 'isbn' || raw.toLowerCase().includes('isbn');
    // Unlabeled identifiers count only when they look like a bare ISBN (not a UUID or store id).
    const bare = !scheme && /^[\dXx\s-]+$/.test(raw);
    const isbn = labeled || bare ? normalizeIsbn(raw) : null;
    if (isbn) return isbn;
  }
  return null;
}

const parseNumber = (value) => (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value) ? Number(value) : null);

function readPublication(opf) {
  const metadata = descendants(opf, 'metadata');
  const fields = (local) => metadata.flatMap((node) => children(node, local));
  const first = (local) => textOf(fields(local)[0]);
  let series = null;
  let seriesIndex = null;
  for (const meta of fields('meta')) {
    const name = attr(meta, 'name');
    const content = attr(meta, 'content');
    if (!content) continue;
    if (name === 'calibre:series') series = content;
    else if (name === 'calibre:series_index') seriesIndex = parseNumber(content);
  }
  return {
    title: first('title'),
    creators: fields('creator').map(textOf).filter(Boolean),
    publisher: first('publisher'),
    date: first('date'),
    language: first('language'),
    description: first('description'),
    isbn: opfIsbn(fields('identifier')),
    series,
    seriesIndex,
  };
}

function manifestItems(opf) {
  return descendants(opf, 'manifest').flatMap((node) => children(node, 'item')).flatMap((item) => {
    const id = attr(item, 'id');
    const href = attr(item, 'href');
    if (!id || !href) return [];
    return [{ id, href, type: attr(item, 'media-type') ?? '', properties: attr(item, 'properties') ?? '' }];
  });
}

// ---------------------------------------------------------------------------
// Copyright page

const hasKeyword = (lowerText) => COPYRIGHT_KEYWORDS.some((keyword) => lowerText.includes(keyword.toLowerCase()));

function guideCandidates(opf, opfDir) {
  for (const reference of descendants(opf, 'guide').flatMap((node) => children(node, 'reference'))) {
    if (!(attr(reference, 'type') ?? '').toLowerCase().includes('copyright')) continue;
    const href = attr(reference, 'href');
    if (href) return [{ source: 'guide', path: resolveHref(opfDir, href) }];
  }
  return [];
}

function ncxCandidates(zip, opf, items, opfDir) {
  const spine = descendants(opf, 'spine')[0];
  const tocId = spine && attr(spine, 'toc');
  const item = (tocId && items.find((entry) => entry.id === tocId)) || items.find((entry) => entry.type === 'application/x-dtbncx+xml');
  if (!item) return [];
  const path = resolveHref(opfDir, item.href);
  const bytes = zip.read(path);
  if (!bytes) return [];
  const doc = parseMarkup(decodeText(bytes));
  const candidates = [];
  for (const point of descendants(doc, 'navPoint')) {
    const label = (textOf(descendants(point, 'text')[0]) ?? '').toLowerCase();
    if (!hasKeyword(label)) continue;
    const content = descendants(point, 'content')[0];
    const src = content && attr(content, 'src');
    // NCX hrefs are relative to the NCX file.
    if (src) candidates.push({ source: 'ncx', path: resolveHref(dirname(path), src) });
  }
  return candidates;
}

function navCandidates(zip, items, opfDir) {
  const item = items.find((entry) => entry.properties.split(/\s+/).includes('nav'));
  if (!item) return [];
  const path = resolveHref(opfDir, item.href);
  const bytes = zip.read(path);
  if (!bytes) return [];
  const doc = parseMarkup(decodeText(bytes));
  const candidates = [];
  for (const anchor of descendants(doc, 'a')) {
    const href = attr(anchor, 'href');
    if (!href) continue;
    const label = (textOf(anchor) ?? '').toLowerCase();
    const type = (attr(anchor, 'epub:type') ?? '').toLowerCase();
    // Nav hrefs are relative to the nav document.
    if (hasKeyword(label) || type.includes('copyright')) candidates.push({ source: 'nav', path: resolveHref(dirname(path), href) });
  }
  return candidates;
}

function spinePaths(opf, items, opfDir) {
  const byId = new Map();
  for (const item of items) if (!byId.has(item.id)) byId.set(item.id, item.href);
  return descendants(opf, 'spine')
    .flatMap((node) => children(node, 'itemref'))
    .map((ref) => byId.get(attr(ref, 'idref') ?? ''))
    .filter(Boolean)
    .map((href) => resolveHref(opfDir, href));
}

const NUMERAL = '[0-9０-９一二三四五六七八九十百零〇]+';
const DATED = String.raw`\d{4}\s*年\s*(?:\d{1,2}\s*月\s*)?`;
const EDITION = new RegExp(`(?:${DATED})?第\\s*${NUMERAL}\\s*版`);
const PRINTING = new RegExp(`(?:${DATED})?第\\s*${NUMERAL}\\s*次\\s*印(?:\\s*刷)?`);
// Unlabeled edition: dated ("2011年6月第1版") or directly followed by a printing.
const LOOSE_EDITION = new RegExp(`${DATED}第\\s*${NUMERAL}\\s*版|第\\s*${NUMERAL}\\s*版(?=\\s*(?:${DATED})?第\\s*${NUMERAL}\\s*次\\s*印)`);
const LABELS = {
  title: '[书書]\\s*名',
  author: '作\\s*者|著\\s*者',
  translator: '[译譯]\\s*者',
  publisher: '出\\s*版\\s*社|出\\s*版\\s*[发發]\\s*行',
  date: '出\\s*版\\s*(?:[时時]\\s*[间間]|日\\s*期)',
  edition: '版\\s*次',
  printing: '印\\s*次',
  price: '定\\s*[价價]',
};
const labelLine = (label, separator = '[：:]') => new RegExp(`(?:${label})${separator}\\s*(.+?)(?:\\n|$)`);
const FIELD_LINES = {
  title: labelLine(LABELS.title),
  author: labelLine(LABELS.author),
  translator: labelLine(LABELS.translator),
  publisher: labelLine(LABELS.publisher),
  date: labelLine(LABELS.date),
  edition: labelLine(LABELS.edition),
  printing: labelLine(LABELS.printing),
  price: labelLine(LABELS.price, '[：:\\s]'),
};
// A value ends where another label starts on the same line ("版次：… 印次：…").
const NEXT_LABEL = new RegExp(`\\s+(?:${Object.values(LABELS).join('|')}|ISBN|开\\s*本|印\\s*张|字\\s*数|[责責]任[编編][辑輯])[：:\\s]`, 'i');
const ISBN_PATTERN = /ISBN[：:\s]*([0-9X\-－‐–]{10,17})/gi;
const CIP_HEAD = /[图圖]\s*[书書]\s*在\s*版\s*[编編]\s*目|CIP\s*[)）]?\s*[数數]\s*[据據](?!\s*核)|cataloging[\s-]+in[\s-]+publication/i;
const CIP_CODE = /CIP\s*[数數]\s*[据據]\s*核\s*字/i;

function labeledValue(text, key) {
  const match = FIELD_LINES[key].exec(text);
  if (!match) return null;
  const cut = NEXT_LABEL.exec(match[1]);
  return nonEmpty(cut ? match[1].slice(0, cut.index) : match[1]);
}

/** The CIP block: from the 图书在版编目（CIP）数据 heading through the 核字 line. */
function cipBlock(text) {
  const lines = text.split('\n');
  const head = lines.findIndex((line) => CIP_HEAD.test(line));
  const code = lines.findIndex((line, index) => index >= Math.max(head, 0) && CIP_CODE.test(line));
  if (head < 0) return code < 0 ? null : nonEmpty(lines[code]);
  const last = code >= 0 && code - head <= 8 ? code : Math.min(lines.length - 1, head + 4);
  return nonEmpty(lines.slice(head, last + 1).join('\n').slice(0, 600));
}

function parseCopyrightText(text) {
  let isbn = null;
  for (const match of text.matchAll(ISBN_PATTERN)) {
    isbn = normalizeIsbn(match[1]);
    if (isbn) break;
  }
  const edition = labeledValue(text, 'edition');
  const printing = labeledValue(text, 'printing');
  const fields = {
    isbn,
    title: labeledValue(text, 'title'),
    author: labeledValue(text, 'author'),
    translator: labeledValue(text, 'translator'),
    publisher: labeledValue(text, 'publisher'),
    date: labeledValue(text, 'date'),
    edition: edition ? EDITION.exec(edition)?.[0] ?? edition : LOOSE_EDITION.exec(text)?.[0] ?? null,
    printing: printing ? PRINTING.exec(printing)?.[0] ?? printing : PRINTING.exec(text)?.[0] ?? null,
    price: labeledValue(text, 'price'),
    cip: cipBlock(text),
  };
  return Object.values(fields).some((value) => value !== null) ? fields : null;
}

function capText(text) {
  if (text.length <= TEXT_LIMIT) return text;
  const code = text.charCodeAt(TEXT_LIMIT - 1);
  const end = code >= 0xd800 && code <= 0xdbff ? TEXT_LIMIT - 1 : TEXT_LIMIT;
  return text.slice(0, end).trimEnd();
}

const NOT_FOUND = Object.freeze({
  found: false, source: null, file: null, isbn: null, title: null, author: null, translator: null,
  publisher: null, date: null, edition: null, printing: null, price: null, cip: null, text: null,
});

function readCopyright(zip, opf, opfDir) {
  const items = manifestItems(opf);
  const candidates = [
    ...guideCandidates(opf, opfDir),
    ...ncxCandidates(zip, opf, items, opfDir),
    ...navCandidates(zip, items, opfDir),
  ];
  const spine = spinePaths(opf, items, opfDir).slice(0, SPINE_FALLBACK_LIMIT).map((path) => ({ source: 'spine', path }));
  const tried = new Set();
  for (const { source, path } of [...candidates, ...spine]) {
    if (tried.has(path)) continue;
    tried.add(path);
    const bytes = zip.read(path);
    if (!bytes) continue;
    const text = htmlToText(decodeText(bytes));
    // Spine pages must mention a copyright keyword before parsing.
    if (source === 'spine' && !hasKeyword(text.toLowerCase())) continue;
    const fields = parseCopyrightText(text);
    if (fields) return { found: true, source, file: path, ...fields, text: capText(text) };
  }
  return { ...NOT_FOUND };
}

// ---------------------------------------------------------------------------
// Entry point

function sizeOption(value, fallback, name) {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be a positive number`);
  return Math.floor(value);
}

/**
 * Read OPF publication metadata and the parsed copyright page from EPUB bytes.
 * Throws Error with `code` = not_zip | missing_container | missing_opf | too_large.
 */
export function readEpubEvidence(buffer, { maxEntryBytes, maxTotalBytes } = {}) {
  const zip = openZip(toBuffer(buffer), {
    maxEntryBytes: sizeOption(maxEntryBytes, DEFAULT_MAX_ENTRY_BYTES, 'maxEntryBytes'),
    maxTotalBytes: sizeOption(maxTotalBytes, DEFAULT_MAX_TOTAL_BYTES, 'maxTotalBytes'),
  });
  const container = zip.read('META-INF/container.xml');
  const opfPath = container && opfPathFromContainer(container);
  if (!opfPath) throw evidenceError('missing_container', 'META-INF/container.xml is missing or names no rootfile');
  const opfBytes = zip.read(opfPath);
  if (!opfBytes) throw evidenceError('missing_opf', `OPF package ${opfPath} is missing`);
  const opf = parseMarkup(decodeText(opfBytes));
  return {
    publication: readPublication(opf),
    copyright: readCopyright(zip, opf, dirname(opfPath)),
  };
}
