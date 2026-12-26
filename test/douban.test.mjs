import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createDoubanClient, parseSearchResults, parseSubjectPage } from '../src/infrastructure/douban.mjs';

const fixture = (name) => readFileSync(new URL(`./fixtures/douban/${name}`, import.meta.url), 'utf8');
const SUBJECT = fixture('subject.html');
const SEARCH = fixture('search.html');

// Inline fixture from CalibreMate's DoubanParserTests.
const SWIFT_BOOK_PAGE = `
<html><body>
  <a class="bn-sharing" data-url="https://book.douban.com/subject/1084336/"></a>
  <h1><span property="v:itemreviewed">小王子</span></h1>
  <a class="nbg" href="https://img.example.com/cover.jpg"><img src="s.jpg"/></a>
  <div id="info">
    <span class="pl">作者:</span> <a href="/author/1">安托万·德·圣埃克苏佩里</a><br/>
    <span class="pl">出版社:</span> 人民文学出版社<br/>
    <span class="pl">副标题:</span> 献给长成了大人的孩子们<br/>
    <span class="pl">译者:</span> <a href="/author/2">马振骋</a> / <a href="/author/3">另一译者</a><br/>
    <span class="pl">出版年:</span> 2003-8<br/>
    <span class="pl">页数:</span> 97<br/>
    <span class="pl">定价:</span> 22.00元<br/>
    <span class="pl">ISBN:</span> 9787020042494<br/>
  </div>
  <div id="link-report">
    <span class="short"><div class="intro"><p>被截断的简介…</p></div></span>
    <span class="all"><div class="intro"><p>第一段简介。</p><p>第二段简介。</p></div></span>
  </div>
  <script>criteria = '7:童话|7:法国|3:noise|7:童话'</script>
</body></html>`;

/** Fake fetch answering from a URL → response factory map; records every call. */
function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    let result = routes[url];
    if (!result) throw new TypeError('fetch failed');
    while (typeof result === 'function') result = await result(url, init);
    return result;
  };
  fn.calls = calls;
  return fn;
}

// Factories, so every request gets a fresh Response.
const html = (body, status = 200, headers = {}) => () => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...headers } });
const redirect = (location, status = 302) => () => new Response(null, { status, headers: { location } });

// MARK: ported Swift parser tests

test('Swift fixture: subject page extracts every field', () => {
  const book = parseSubjectPage(SWIFT_BOOK_PAGE, 'https://douban.com/x');
  assert.equal(book.id, '1084336', 'id from the bn-sharing canonical URL');
  assert.equal(book.url, 'https://book.douban.com/subject/1084336/');
  assert.equal(book.title, '小王子');
  assert.equal(book.subtitle, '献给长成了大人的孩子们');
  assert.deepEqual(book.authors, ['安托万·德·圣埃克苏佩里']);
  assert.deepEqual(book.translators, ['马振骋', '另一译者'], 'multiple translators split on /');
  assert.equal(book.publisher, '人民文学出版社');
  assert.equal(book.pubdate, '2003-8');
  assert.equal(book.pages, '97');
  assert.equal(book.price, '22.00元');
  assert.equal(book.cover, 'https://img.example.com/cover.jpg');
  assert.equal(book.isbn, '9787020042494');
  assert.equal(book.summary, '第一段简介。\n\n第二段简介。', 'full intro wins over the .short variant');
  assert.deepEqual(book.tags, ['童话', '法国'], 'only 7: entries, deduped');
  assert.equal(book.rating, null);
  assert.equal(book.ratingCount, null);
  assert.equal(book.authorIntro, null);
});

test('Swift fixture: a ten-digit ISBN is kept as is', () => {
  const book = parseSubjectPage(SWIFT_BOOK_PAGE.replace('9787020042494', '7020042491'), 'https://douban.com/x');
  assert.equal(book.isbn, '7020042491');
});

test('Swift fixture: a page without a title is not a book', () => {
  assert.equal(parseSubjectPage("<html><body><div id='info'><span class='pl'>作者:</span> 某人<br/></div></body></html>", 'https://douban.com/x'), null);
  assert.equal(parseSubjectPage('', null), null);
});

test('Swift fixture: search results unwrap redirects, drop non-books, dedupe', () => {
  const page = `<html><body>
    <a class="nbg" href="https://www.douban.com/link2/?url=https%3A%2F%2Fbook.douban.com%2Fsubject%2F1084336%2F"></a>
    <a class="nbg" href="https://book.douban.com/subject/2567698/"></a>
    <a class="nbg" href="https://movie.douban.com/celebrity/1000/"></a>
    <a class="nbg" href="https://book.douban.com/subject/1084336/"></a>
    <a class="nbg" href="https://book.douban.com/subject/123"></a>
    <a class="nbg" href="https://book.douban.com/tag/小说"></a>
  </body></html>`;
  assert.deepEqual(parseSearchResults(page).map(r => r.url), [
    'https://book.douban.com/subject/1084336/',
    'https://book.douban.com/subject/2567698/',
    'https://book.douban.com/subject/123/',
  ]);
});

// MARK: search results

test('search results carry ids, titles and canonical subject URLs', () => {
  assert.deepEqual(parseSearchResults(SEARCH), [
    { id: '3066477', url: 'https://book.douban.com/subject/3066477/', title: '三体Ⅱ' },
    { id: '2567698', url: 'https://book.douban.com/subject/2567698/', title: '三体 & 地球往事' },
    { id: '5363767', url: 'https://book.douban.com/subject/5363767/', title: '三体Ⅲ' },
  ], 'movie subject dropped, repeated 3066477 deduped, titles from title attr, heading, or img alt');
});

test('search results are capped at 20', () => {
  const links = Array.from({ length: 30 }, (_, i) => `<a class="nbg" href="https://book.douban.com/subject/${i + 1}/"></a>`).join('');
  assert.equal(parseSearchResults(`<body>${links}</body>`).length, 20);
});

// MARK: subject page

test('subject page: authors vs translators, publisher, 出品方, 出版年, 页数, 定价, 丛书, ISBN, rating, summary', () => {
  const book = parseSubjectPage(SUBJECT, 'https://book.douban.com/subject/6082808/');
  assert.deepEqual(book, {
    id: '6082808',
    url: 'https://book.douban.com/subject/6082808/',
    title: '百年孤独',
    subtitle: '五十周年纪念版',
    originalTitle: 'Cien años de soledad',
    authors: ['[哥伦比亚] 加西亚·马尔克斯'],
    translators: ['范晔', '另一&译者'],
    publisher: '南海出版公司',
    producer: '新经典文化',
    pubdate: '2011-6',
    pages: '360',
    price: '39.50元',
    binding: '精装',
    series: '新经典文库：加西亚·马尔克斯作品',
    isbn: '9787544253994',
    rating: 9.3,
    ratingCount: 484017,
    tags: ['百年孤独', '加西亚·马尔克斯', '魔幻现实主义', '经典'],
    summary: '《百年孤独》是魔幻现实主义文学的代表作，描写了布恩迪亚家族七代人的传奇故事。\n\n1982年加西亚•马尔克斯获得诺贝尔文学奖。',
    authorIntro: '加西亚•马尔克斯（Gabriel García Márquez）1927年出生于哥伦比亚。\n\n1982年获诺贝尔文学奖。',
    cover: 'https://img3.doubanio.com/view/subject/l/public/s27237850.jpg',
  });
});

test('subject page: labels inside scripts or comments are ignored, missing values are null', () => {
  const page = `<body><h1><span property="v:itemreviewed"> 书 &amp; 名 </span></h1>
    <!-- <span class="pl">出版社:</span> 假的<br/> -->
    <div id="info"><span class="pl">作者:</span> 甲 / 乙 ： 丙<br/><span class="pl">出版年:</span> 2020<br/></div>
    <script>var x = '<span class="pl">页数:</span> 999<br/>';</script></body>`;
  const book = parseSubjectPage(page, 'https://book.douban.com/subject/42/');
  assert.equal(book.title, '书 & 名');
  assert.equal(book.id, '42', 'id falls back to the fetched URL');
  assert.deepEqual(book.authors, ['甲', '乙 丙'], 'colons in plain-text names become spaces, as in Swift');
  assert.equal(book.pubdate, '2020');
  for (const key of ['publisher', 'pages', 'price', 'series', 'isbn', 'producer', 'summary', 'cover', 'rating']) assert.equal(book[key], null, key);
  assert.deepEqual(book.translators, []);
});

test('subject page: summary and author intro are capped at 2000 chars, arrays at 20', () => {
  const long = '字'.repeat(5000);
  const many = Array.from({ length: 40 }, (_, i) => `<a>作者${i}</a>`).join(' / ');
  const page = `<body><span property="v:itemreviewed">长</span><div id="info"><span class="pl">作者:</span> ${many}<br/></div>
    <div id="link-report"><div class="intro"><p>${long}</p></div></div>
    <h2><span>作者简介</span></h2><div class="indent"><div class="intro"><p>${long}</p></div></div></body>`;
  const book = parseSubjectPage(page, 'https://book.douban.com/subject/7/');
  assert.equal(book.summary.length, 2000);
  assert.ok(book.summary.endsWith('…'));
  assert.equal(book.authorIntro.length, 2000);
  assert.equal(book.authors.length, 20);
  assert.equal(book.authors[19], '作者19');
});

// MARK: client

test('fetchByIsbn follows the ISBN redirect with Douban headers', async () => {
  const fetch = fakeFetch({
    'https://book.douban.com/isbn/9787544253994/': redirect('https://book.douban.com/subject/6082808/', 301),
    'https://book.douban.com/subject/6082808/': html(SUBJECT),
  });
  const book = await createDoubanClient({ fetch }).fetchByIsbn(' 978-7-5442-5399-4 ');
  assert.equal(book.id, '6082808');
  assert.equal(book.title, '百年孤独');
  assert.deepEqual(fetch.calls.map(c => c.url), ['https://book.douban.com/isbn/9787544253994/', 'https://book.douban.com/subject/6082808/']);
  const { headers, redirect: mode, method, signal } = fetch.calls[0].init;
  assert.equal(method, 'GET');
  assert.equal(mode, 'manual');
  assert.ok(signal instanceof AbortSignal);
  assert.match(headers['User-Agent'], /^Mozilla\/5\.0 \(Windows NT 6\.1; Win64; x64\).*Chrome\/71\.0\.3573\.0/);
  assert.equal(headers.Referer, 'https://book.douban.com/');
});

test('fetchByIsbn returns null for 404 or a redirect to a non-subject page', async () => {
  const missing = fakeFetch({ 'https://book.douban.com/isbn/9787000000001/': html('<title>出现了一个问题...</title>', 404) });
  assert.equal(await createDoubanClient({ fetch: missing }).fetchByIsbn('9787000000001'), null);
  const elsewhere = fakeFetch({
    'https://book.douban.com/isbn/9787000000001/': redirect('/'),
    'https://book.douban.com/': html('<title>豆瓣读书</title>'),
  });
  assert.equal(await createDoubanClient({ fetch: elsewhere }).fetchByIsbn('9787000000001'), null);
});

test('fetchByIsbn rejects bad ISBNs without calling fetch', async () => {
  const fetch = fakeFetch({});
  const client = createDoubanClient({ fetch });
  for (const bad of ['', '   ', '12345', '9787544253995', '7020042492', '978754425399X', '../../x', '9787544253994/../a', null, 9787544253994]) {
    await assert.rejects(client.fetchByIsbn(bad), { code: 'invalid_isbn' }, String(bad));
  }
  assert.equal(fetch.calls.length, 0);
  // ISBN-10 with an X check digit is valid.
  const ok = fakeFetch({ 'https://book.douban.com/isbn/080442957X/': html('', 404) });
  assert.equal(await createDoubanClient({ fetch: ok }).fetchByIsbn('0-8044-2957-x'), null);
});

test('search requests the book category and loads subject pages in order', async () => {
  const page = (id, title) => html(`<body><a class="bn-sharing" data-url="https://book.douban.com/subject/${id}/"></a><span property="v:itemreviewed">${title}</span></body>`);
  const fetch = fakeFetch({
    'https://www.douban.com/search?cat=1001&q=%E4%B8%89%E4%BD%93%20%E5%88%98': html(SEARCH),
    'https://book.douban.com/subject/3066477/': async () => { await new Promise(r => setTimeout(r, 20)); return page(3066477, '三体Ⅱ'); },
    'https://book.douban.com/subject/2567698/': () => html('', 500),
    'https://book.douban.com/subject/5363767/': page(5363767, '三体Ⅲ'),
  });
  const client = createDoubanClient({ fetch });
  const books = await client.search('  三体 刘 ');
  assert.deepEqual(books.map(b => b.title), ['三体Ⅱ', '三体Ⅲ'], 'search order kept, failed page dropped');
  assert.equal(fetch.calls[0].init.headers.Referer, 'https://book.douban.com/');

  const limited = await client.search('三体 刘', { count: 1 });
  assert.deepEqual(limited.map(b => b.id), ['3066477']);
  assert.deepEqual(await client.search('   '), []);
  // A cut through a surrogate pair still yields a valid request.
  await assert.rejects(client.search('a'.repeat(199) + '😀'), { code: 'unreachable' });
});

test('redirects stay on book.douban.com / www.douban.com and stop after 3', async () => {
  const start = 'https://book.douban.com/isbn/9787544253994/';
  for (const location of ['https://evil.example/subject/1/', 'http://book.douban.com/subject/1/', 'https://movie.douban.com/subject/1/',
    'https://book.douban.com.evil.example/subject/1/', 'https://book.douban.com:8443/subject/1/']) {
    const fetch = fakeFetch({ [start]: redirect(location) });
    await assert.rejects(createDoubanClient({ fetch }).fetchByIsbn('9787544253994'), { code: 'bad_redirect' }, location);
    assert.equal(fetch.calls.length, 1, location);
  }
  const hop = (n) => `https://book.douban.com/hop/${n}`;
  const chain = fakeFetch({ [start]: redirect(hop(1)), [hop(1)]: redirect(hop(2)), [hop(2)]: redirect(hop(3)), [hop(3)]: redirect(hop(4)) });
  await assert.rejects(createDoubanClient({ fetch: chain }).fetchByIsbn('9787544253994'), { code: 'bad_redirect' });
  assert.equal(chain.calls.length, 4, 'three redirects followed, the fourth refused');
  const viaWww = fakeFetch({
    [start]: redirect('https://www.douban.com/link2/?x=1'), 'https://www.douban.com/link2/?x=1': redirect('https://book.douban.com/subject/6082808/'),
    'https://book.douban.com/subject/6082808/': html(SUBJECT),
  });
  assert.equal((await createDoubanClient({ fetch: viaWww }).fetchByIsbn('9787544253994')).id, '6082808');
});

test('403, 418, 429, captcha pages and login redirects are reported as blocked', async () => {
  const url = 'https://book.douban.com/isbn/9787544253994/';
  for (const status of [403, 418, 429]) {
    await assert.rejects(createDoubanClient({ fetch: fakeFetch({ [url]: html('', status) }) }).fetchByIsbn('9787544253994'), { code: 'blocked', status });
  }
  const captcha = `<html><head><title>禁止访问</title></head><body><form id="sec" method="post">
    <p>检测到有异常请求从你的 IP 发出，请 <a href="https://www.douban.com/accounts/login">登录</a> 使用豆瓣。</p>
    <img id="captcha_image" src="https://www.douban.com/misc/captcha?id=abc"><input name="captcha-solution"></form></body></html>`;
  const page = fakeFetch({ [url]: redirect('https://book.douban.com/subject/1/'), 'https://book.douban.com/subject/1/': html(captcha) });
  await assert.rejects(createDoubanClient({ fetch: page }).fetchByIsbn('9787544253994'), { code: 'blocked' });
  const search = fakeFetch({ 'https://www.douban.com/search?cat=1001&q=x': html(captcha) });
  await assert.rejects(createDoubanClient({ fetch: search }).search('x'), { code: 'blocked' });
  for (const location of ['https://sec.douban.com/b?r=https%3A%2F%2Fbook.douban.com%2F', 'https://accounts.douban.com/passport/login']) {
    await assert.rejects(createDoubanClient({ fetch: fakeFetch({ [url]: redirect(location) }) }).fetchByIsbn('9787544253994'), { code: 'blocked' }, location);
  }
  // A normal subject page mentioning a login link is not a block page.
  const fine = fakeFetch({ [url]: redirect('https://book.douban.com/subject/6082808/'), 'https://book.douban.com/subject/6082808/': html(SUBJECT) });
  assert.equal((await createDoubanClient({ fetch: fine }).fetchByIsbn('9787544253994')).id, '6082808');
});

test('network errors, timeouts, other statuses and caller aborts', async () => {
  const url = 'https://book.douban.com/isbn/9787544253994/';
  await assert.rejects(createDoubanClient({ fetch: fakeFetch({}) }).fetchByIsbn('9787544253994'), { code: 'unreachable' });
  await assert.rejects(createDoubanClient({ fetch: fakeFetch({ [url]: html('', 502) }) }).fetchByIsbn('9787544253994'), { code: 'http_502', status: 502 });

  const hang = (_url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
  await assert.rejects(createDoubanClient({ fetch: fakeFetch({ [url]: hang }), timeoutMs: 20 }).fetchByIsbn('9787544253994'), { code: 'timeout' });

  const controller = new AbortController();
  const pending = createDoubanClient({ fetch: fakeFetch({ [url]: hang }) }).fetchByIsbn('9787544253994', { signal: controller.signal });
  controller.abort(new Error('stop'));
  await assert.rejects(pending, { message: 'stop' });
});

test('bodies over 3 MB are refused, declared or streamed', async () => {
  const url = 'https://book.douban.com/subject/1/';
  const start = 'https://book.douban.com/isbn/9787544253994/';
  const declared = fakeFetch({ [start]: redirect(url), [url]: () => html('x', 200, { 'content-length': String(3 * 1024 * 1024 + 1) }) });
  await assert.rejects(createDoubanClient({ fetch: declared }).fetchByIsbn('9787544253994'), { code: 'too_large' });

  let pulled = 0;
  const stream = () => new Response(new ReadableStream({
    pull(controller) { pulled += 1; controller.enqueue(new Uint8Array(512 * 1024).fill(0x61)); },
  }), { status: 200 });
  await assert.rejects(createDoubanClient({ fetch: fakeFetch({ [start]: redirect(url), [url]: stream }) }).fetchByIsbn('9787544253994'), { code: 'too_large' });
  assert.ok(pulled <= 8, 'stops reading soon after the cap');

  const atCap = SUBJECT + ' '.repeat(3 * 1024 * 1024 - Buffer.byteLength(SUBJECT));
  const ok = fakeFetch({ [start]: redirect('https://book.douban.com/subject/6082808/'), 'https://book.douban.com/subject/6082808/': html(atCap) });
  assert.equal((await createDoubanClient({ fetch: ok }).fetchByIsbn('9787544253994')).id, '6082808');
});
