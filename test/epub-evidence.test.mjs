import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { htmlToText, readEpubEvidence } from '../src/infrastructure/epub-evidence.mjs';

// --- Minimal in-memory ZIP writer for fixtures ------------------------------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * entries: [{ name, data, method?, declaredSize?, zip64Size? }]
 * `declaredSize` lies about the uncompressed size in the central directory;
 * `zip64Size` (BigInt) stores the size in a ZIP64 extra field instead.
 */
function makeZip(entries, { method = 8 } = {}) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const m = entry.method ?? method;
    const body = m === 8 ? deflateRawSync(data) : data;
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(m, 8);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    let extra = Buffer.alloc(0);
    if (entry.zip64Size !== undefined) {
      extra = Buffer.alloc(12);
      extra.writeUInt16LE(1, 0);
      extra.writeUInt16LE(8, 2);
      extra.writeBigUInt64LE(entry.zip64Size, 4);
    }
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(m, 10);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(entry.zip64Size !== undefined ? 0xffffffff : entry.declaredSize ?? data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(extra.length, 30);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, body);
    centrals.push(central, name, extra);
    offset += local.length + name.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const makeEpub = (files, options) => makeZip(
  Object.entries(files).map(([name, data]) => ({ name, data, method: name === 'mimetype' ? 0 : undefined })),
  options,
);

// --- Fixtures (mirroring CalibreMate's EPUBMetadataReaderTests) -------------

const container = `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;

function opf({ guide = false, ncx = true, extraManifest = '', spine = ['cr', 'ch1'], extraMeta = '' } = {}) {
  return `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
    <dc:title>深入理解Java虚拟机（第2版）</dc:title>
    <dc:creator opf:role="aut">周志明</dc:creator>
    <dc:publisher>机械工业出版社</dc:publisher>
    <dc:date>2013-09-01</dc:date>
    <dc:language>zh</dc:language>
    <dc:identifier id="bookid" opf:scheme="ISBN">978-7-111-42190-0</dc:identifier>
    <dc:description>JVM 权威指南</dc:description>
    ${extraMeta}
  </metadata>
  <manifest>
    ${ncx ? '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>' : ''}
    <item id="cr" href="copyright.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
    ${extraManifest}
  </manifest>
  <spine${ncx ? ' toc="ncx"' : ''}>
    ${spine.map((id) => `<itemref idref="${id}"/>`).join('\n    ')}
  </spine>
  ${guide ? '<guide><reference type="copyright-page" title="版权" href="copyright.xhtml"/></guide>' : ''}
</package>`;
}

const ncx = `<?xml version="1.0"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <navMap>
    <navPoint id="n1"><navLabel><text>版权信息</text></navLabel><content src="copyright.xhtml"/></navPoint>
    <navPoint id="n2"><navLabel><text>第1章</text></navLabel><content src="chapter1.xhtml"/></navPoint>
  </navMap>
</ncx>`;

const xhtml = (body) => `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Page</title></head><body>${body}</body></html>`;

const copyrightPage = xhtml(`
<p>书名：深入理解Java虚拟机</p>
<p>作者：周志明</p>
<p>出版社：机械工业出版社</p>
<p>出版时间：2013年9月</p>
<p>ISBN：978-7-111-42190-0</p>`);

const chapter = xhtml('<p>第一章 正文内容。</p>');

const baseFiles = (overrides = {}) => ({
  mimetype: 'application/epub+zip',
  'META-INF/container.xml': container,
  'OEBPS/content.opf': opf({ guide: true }),
  'OEBPS/toc.ncx': ncx,
  'OEBPS/copyright.xhtml': copyrightPage,
  'OEBPS/chapter1.xhtml': chapter,
  ...overrides,
});

const withoutKeys = (object, ...keys) => Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));

// --- Tests -------------------------------------------------------------------

test('reads OPF publication metadata, ISBN identifier and calibre series', () => {
  const extraMeta = `
    <dc:identifier opf:scheme="uuid">urn:uuid:aabbccdd-1234-5678-9012-3eeeffaabbcc</dc:identifier>
    <meta name="calibre:series" content="JVM 系列"/>
    <meta name="calibre:series_index" content="2"/>
    <dc:identifier opf:scheme="ISBN">978-7-111-42190-0</dc:identifier>`;
  // The UUID identifier comes first and must be skipped.
  const opfWithUuidFirst = opf({ guide: true, extraMeta }).replace(/<dc:identifier id="bookid"[^<]*<\/dc:identifier>/, '');
  assert.ok(opfWithUuidFirst.indexOf('urn:uuid') < opfWithUuidFirst.indexOf('978-7-111-42190-0'));
  const { publication } = readEpubEvidence(makeEpub(baseFiles({ 'OEBPS/content.opf': opfWithUuidFirst })));
  assert.deepEqual(publication, {
    title: '深入理解Java虚拟机（第2版）',
    creators: ['周志明'],
    publisher: '机械工业出版社',
    date: '2013-09-01',
    language: 'zh',
    description: 'JVM 权威指南',
    isbn: '9787111421900',
    series: 'JVM 系列',
    seriesIndex: 2,
  });
});

test('a UUID identifier with 13 digits is not mistaken for an ISBN', () => {
  const uuidOnly = opf().replace(
    /<dc:identifier id="bookid"[^<]*<\/dc:identifier>/,
    '<dc:identifier id="bookid">urn:uuid:aabbccdd-1234-5678-9012-3eeeffaabbcc</dc:identifier>',
  );
  const { publication } = readEpubEvidence(makeEpub(baseFiles({ 'OEBPS/content.opf': uuidOnly })));
  assert.equal(publication.isbn, null);
  assert.equal(publication.series, null);
  assert.equal(publication.seriesIndex, null);
});

test('extracts the copyright page via the OPF guide', () => {
  const files = withoutKeys(baseFiles(), 'mimetype', 'OEBPS/toc.ncx');
  const { copyright } = readEpubEvidence(makeEpub(files));
  assert.equal(copyright.found, true);
  assert.equal(copyright.source, 'guide');
  assert.equal(copyright.file, 'OEBPS/copyright.xhtml');
  assert.equal(copyright.isbn, '9787111421900');
  assert.equal(copyright.title, '深入理解Java虚拟机');
  assert.equal(copyright.author, '周志明');
  assert.equal(copyright.publisher, '机械工业出版社');
  assert.equal(copyright.date, '2013年9月');
  assert.equal(copyright.translator, null);
  assert.ok(copyright.text.includes('书名：深入理解Java虚拟机\n作者：周志明'));
});

test('extracts the copyright page via the NCX label 版权信息 when there is no guide', () => {
  const { copyright, publication } = readEpubEvidence(makeEpub(baseFiles({ 'OEBPS/content.opf': opf({ guide: false }) })));
  assert.equal(copyright.source, 'ncx');
  assert.equal(copyright.file, 'OEBPS/copyright.xhtml');
  assert.equal(copyright.isbn, '9787111421900');
  assert.equal(publication.isbn, '9787111421900');
});

test('extracts the copyright page via an EPUB 3 nav with relative, percent-encoded hrefs', () => {
  const nav = xhtml(`<nav xmlns:epub="http://www.idpf.org/2007/ops" epub:type="toc"><ol>
    <li><a href="../Text/chapter1.xhtml">第一章</a></li>
    <li><a href="../Text/%E7%89%88%E6%9D%83%20%E9%A1%B5.xhtml#top"><span>版权</span><span>页</span></a></li>
  </ol></nav>`);
  const opf3 = opf({
    ncx: false,
    spine: ['ch1'],
    extraManifest: '<item id="nav" href="Nav/nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>',
  });
  const files = {
    'META-INF/container.xml': container,
    'OEBPS/content.opf': opf3,
    'OEBPS/Nav/nav.xhtml': nav,
    'OEBPS/Text/版权 页.xhtml': copyrightPage,
    'OEBPS/Text/chapter1.xhtml': chapter,
  };
  const { copyright } = readEpubEvidence(makeEpub(files));
  assert.equal(copyright.source, 'nav');
  assert.equal(copyright.file, 'OEBPS/Text/版权 页.xhtml');
  assert.equal(copyright.isbn, '9787111421900');
});

test('falls back to early spine pages that mention 版权', () => {
  const page = xhtml(`
    <p>版权所有 侵权必究</p>
    <p>ISBN 978-7-111-42190-0</p>
    <p>2013年9月第1版　2014年3月第2次印刷</p>
    <p>定价 79.00元</p>`);
  const files = {
    'META-INF/container.xml': container,
    'OEBPS/content.opf': opf({ ncx: false, spine: ['ch1', 'cr'] }),
    // A chapter with an ISBN but no copyright keyword must be skipped.
    'OEBPS/chapter1.xhtml': xhtml('<p>参见 ISBN 978-7-5442-5399-4</p>'),
    'OEBPS/copyright.xhtml': page,
  };
  const { copyright } = readEpubEvidence(makeEpub(files));
  assert.equal(copyright.source, 'spine');
  assert.equal(copyright.file, 'OEBPS/copyright.xhtml');
  assert.equal(copyright.isbn, '9787111421900');
  assert.equal(copyright.edition, '2013年9月第1版');
  assert.equal(copyright.printing, '2014年3月第2次印刷');
  assert.equal(copyright.price, '79.00元');
});

test('parses a Chinese copyright page with translator, 出版发行, 版次, 印次, 定价 and CIP', () => {
  const page = xhtml(`
    <h1>版权信息</h1>
    <p>书名：百年孤独</p>
    <p>著者：[哥伦比亚] 加西亚&#183;马尔克斯</p>
    <p>译者：范晔</p>
    <p>出版发行：南海出版公司</p>
    <p>ISBN&#160;978-7-5442-5399-4</p>
    <p>版次：2011年6月第1版　印次：2017年8月第58次印刷</p>
    <p>定价：39.50元</p>
    <div class="cip">
      <p>图书在版编目（CIP）数据</p>
      <p>百年孤独 / （哥伦比亚）加西亚&#183;马尔克斯著；范晔译. —海口：南海出版公司，2011.6</p>
      <p>ISBN 978-7-5442-5399-4</p>
      <p>Ⅰ.①百… Ⅱ.①加…②范… Ⅲ.①长篇小说－哥伦比亚－现代 Ⅳ.①I775.45</p>
      <p>中国版本图书馆CIP数据核字（2011）第083240号</p>
    </div>
    <p>P&amp;Q &lt;x&gt;</p>
    <script>var ISBN = "0000000000";</script>`);
  const { copyright } = readEpubEvidence(makeEpub(baseFiles({ 'OEBPS/copyright.xhtml': page })));
  assert.deepEqual(withoutKeys(copyright, 'text', 'cip'), {
    found: true,
    source: 'guide',
    file: 'OEBPS/copyright.xhtml',
    isbn: '9787544253994',
    title: '百年孤独',
    author: '[哥伦比亚] 加西亚·马尔克斯',
    translator: '范晔',
    publisher: '南海出版公司',
    date: null,
    edition: '2011年6月第1版',
    printing: '2017年8月第58次印刷',
    price: '39.50元',
  });
  const cipLines = copyright.cip.split('\n');
  assert.equal(cipLines.length, 5);
  assert.equal(cipLines[0], '图书在版编目（CIP）数据');
  assert.equal(cipLines[4], '中国版本图书馆CIP数据核字（2011）第083240号');
  assert.ok(copyright.text.includes('ISBN 978-7-5442-5399-4'));
  assert.ok(copyright.text.includes('P&Q <x>'));
  assert.ok(!copyright.text.includes('&#160;'));
  assert.ok(!copyright.text.includes('0000000000'));
});

test('caps the copyright text at 3000 characters', () => {
  const page = xhtml(`<p>ISBN 978-7-111-42190-0</p><p>${'版权所有'.repeat(2000)}</p>`);
  const { copyright } = readEpubEvidence(makeEpub(baseFiles({ 'OEBPS/copyright.xhtml': page })));
  assert.equal(copyright.isbn, '9787111421900');
  assert.ok(copyright.text.length <= 3000);
  assert.ok(copyright.text.startsWith('Page\nISBN 978-7-111-42190-0'));
});

test('returns an empty copyright result when no page matches', () => {
  const files = withoutKeys(baseFiles({ 'OEBPS/content.opf': opf({ ncx: false, spine: ['ch1'] }) }), 'OEBPS/toc.ncx', 'OEBPS/copyright.xhtml');
  const { copyright } = readEpubEvidence(makeEpub(files));
  assert.deepEqual(copyright, {
    found: false, source: null, file: null, isbn: null, title: null, author: null, translator: null,
    publisher: null, date: null, edition: null, printing: null, price: null, cip: null, text: null,
  });
});

test('stored and deflated entries read identically; Uint8Array and ArrayBuffer inputs work', () => {
  const deflated = makeEpub(baseFiles(), { method: 8 });
  const stored = makeEpub(baseFiles(), { method: 0 });
  assert.notEqual(deflated.length, stored.length);
  const expected = readEpubEvidence(deflated);
  assert.equal(expected.copyright.found, true);
  assert.deepEqual(readEpubEvidence(stored), expected);
  const view = new Uint8Array(stored);
  assert.deepEqual(readEpubEvidence(view), expected);
  assert.deepEqual(readEpubEvidence(view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength)), expected);
});

test('rejects input that is not a readable ZIP with not_zip', () => {
  const epub = makeEpub(baseFiles(), { method: 0 });
  const corruptDirectory = Buffer.from(epub);
  corruptDirectory[corruptDirectory.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))] = 0;
  const corruptData = Buffer.from(epub);
  corruptData[epub.indexOf('urn:oasis')] ^= 0xff; // stored container.xml byte -> CRC mismatch
  for (const input of [Buffer.alloc(0), Buffer.from('hello, not a zip'), Buffer.alloc(100, 7), epub.subarray(0, epub.length - 10),
    corruptDirectory, corruptData, 'not bytes']) {
    assert.throws(() => readEpubEvidence(input), { code: 'not_zip' });
  }
});

test('reports missing container and missing OPF', () => {
  assert.throws(() => readEpubEvidence(makeZip([{ name: 'hello.txt', data: 'not an epub' }])), { code: 'missing_container' });
  // Empty archive: only an end-of-central-directory record.
  const empty = Buffer.alloc(22);
  empty.writeUInt32LE(0x06054b50, 0);
  assert.throws(() => readEpubEvidence(empty), { code: 'missing_container' });
  assert.throws(() => readEpubEvidence(makeEpub({ 'META-INF/container.xml': '<container><rootfiles/></container>' })), { code: 'missing_container' });
  assert.throws(() => readEpubEvidence(makeEpub(withoutKeys(baseFiles(), 'OEBPS/content.opf'))), { code: 'missing_opf' });
});

test('rejects entries over the per-entry and total limits', () => {
  const epub = makeEpub(baseFiles());
  const opfSize = Buffer.byteLength(opf({ guide: true }));
  assert.throws(() => readEpubEvidence(epub, { maxEntryBytes: opfSize - 1 }), { code: 'too_large' });
  assert.throws(() => readEpubEvidence(epub, { maxTotalBytes: Buffer.byteLength(container) + 10 }), { code: 'too_large' });
  assert.equal(readEpubEvidence(epub, { maxEntryBytes: 64 * 1024, maxTotalBytes: 128 * 1024 }).copyright.found, true);
  assert.throws(() => readEpubEvidence(epub, { maxEntryBytes: 0 }), RangeError);
});

test('bounds inflated output when the central directory under-reports the size', () => {
  const bomb = Buffer.from(container + ' '.repeat(256 * 1024));
  const epub = makeZip([{ name: 'META-INF/container.xml', data: bomb, declaredSize: 1 }]);
  assert.ok(epub.length < 4096);
  assert.throws(() => readEpubEvidence(epub, { maxEntryBytes: 64 * 1024, maxTotalBytes: 512 * 1024 }), { code: 'too_large' });
  assert.throws(() => readEpubEvidence(epub, { maxEntryBytes: 512 * 1024, maxTotalBytes: 64 * 1024 }), { code: 'too_large' });
  // Within limits the size mismatch is reported as a corrupt archive.
  assert.throws(() => readEpubEvidence(epub, { maxEntryBytes: 1024 * 1024 }), { code: 'not_zip' });
});

test('rejects a ZIP64 entry with an unrepresentable size', () => {
  const epub = makeZip([{ name: 'META-INF/container.xml', data: container, zip64Size: 0xffffffffffffffffn }]);
  assert.throws(() => readEpubEvidence(epub), { code: 'too_large' });
});

test('htmlToText keeps block line breaks', () => {
  const text = htmlToText('<html><body><p>A</p><p>B</p><div>C</div>D<br/>E</body></html>');
  assert.deepEqual(text.split('\n'), ['A', 'B', 'C', 'D', 'E']);
});

test('htmlToText decodes numeric and named entities', () => {
  const text = htmlToText('<p>ISBN&#160;978-7-5399-4393-0</p><p>P&amp;Q &lt;x&gt; &#x4E2D;&copy;</p>');
  assert.ok(!text.includes('&#160;'));
  assert.ok(!text.includes('&amp;'));
  assert.ok(text.includes('ISBN 978-7-5399-4393-0'));
  assert.ok(text.includes('P&Q <x> 中©'));
});
