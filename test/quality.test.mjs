// Cases mirror calibre-app Tests/CalibreMateDomainTests/BookQualityTests.swift.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookFromCalibre, cleanTitle, createRules, evaluateBook, findDuplicates, isInvalidISBN, ruleCatalog, suggestedFix } from '../src/domain/quality.mjs';

const makeBook = (patch = {}) => ({
  id: 1, title: '正常书名', authors: ['某作者'], publisher: '某出版社', pubdate: null, isbn: null,
  tags: [], languages: ['zho'], comments: '简介', formats: ['epub'], hasCover: false, ...patch,
});
const rules = (book) => evaluateBook(book).issues.map(issue => issue.rule);

test('a clean Chinese book passes', () => {
  const result = evaluateBook(makeBook());
  assert.equal(result.verdict, 'ok');
  assert.deepEqual(result.issues, []);
});

test('delete-level rules', () => {
  assert.equal(evaluateBook(makeBook({ authors: ['admin'] })).verdict, 'delete');
  assert.ok(rules(makeBook({ authors: ['admin'] })).includes('spamName'));
  assert.ok(rules(makeBook({ authors: ['关注微信公众号送书'] })).includes('spamPromo'));
  assert.ok(rules(makeBook({ authors: ['seller@example.com'] })).includes('spamEmail'));
  for (const publisher of ['calibre', 'COAY.COM', '123456']) {
    assert.ok(rules(makeBook({ publisher })).includes('badPublisher'), publisher);
  }
  assert.ok(rules(makeBook({ publisher: '集英社' })).includes('japanese'));
  assert.ok(rules(makeBook({ title: 'Clean Code', authors: ['Robert C. Martin'], publisher: 'Prentice Hall', languages: ['eng'] }))
    .includes('nonChinese'));
  assert.ok(rules(makeBook({ tags: ['R18'] })).includes('adult'));
});

test('fix- and review-level rules', () => {
  const url = evaluateBook(makeBook({ publisher: 'www.example.com/pub' }));
  assert.equal(url.verdict, 'fix');
  assert.ok(url.issues.some(issue => issue.rule === 'urlPublisher'));
  assert.ok(rules(makeBook({ tags: ['免费送书'] })).includes('tagSpam'));
  assert.ok(rules(makeBook({ tags: ['汇书网'] })).includes('sourceSiteTag'));
  const gap = evaluateBook(makeBook({ publisher: null, tags: [], comments: null }));
  assert.equal(gap.verdict, 'review');
  assert.ok(gap.issues.some(issue => issue.rule === 'metadataGap'));
  assert.ok(rules(makeBook({ pubdate: new Date(new Date().getFullYear() + 3, 5, 1) })).includes('invalidYear'));
});

test('title cleanup', () => {
  assert.equal(cleanTitle('正文【广告内容很长的推广文字】'), '正文');
  assert.equal(cleanTitle('某书（全三册）'), '某书（全三册）');
  assert.equal(cleanTitle('20210101_红楼梦_曹雪芹', ['曹雪芹']), '红楼梦');
  assert.equal(cleanTitle('三体'), '三体');
});

test('suggested fixes cover only fix-level findings', () => {
  assert.equal(suggestedFix(makeBook()), null);
  assert.deepEqual(suggestedFix(makeBook({ tags: ['免费送书', '技术'] })), { tags: ['技术'] });
  assert.deepEqual(suggestedFix(makeBook({ publisher: 'www.example.com/pub' })), { publisher: '' });
  assert.deepEqual(suggestedFix(makeBook({ title: '正文【广告内容很长的推广文字】' })), { title: '正文' });
  assert.equal(suggestedFix(makeBook({ publisher: '集英社' })), null);
  const fixed = makeBook({ tags: ['免费送书'] });
  Object.assign(fixed, suggestedFix(fixed));
  assert.equal(evaluateBook(fixed).verdict, 'ok');
});

test('a complete book scores 100 and an invalid ISBN keeps 3 points', () => {
  const complete = evaluateBook(makeBook({
    title: '三体', authors: ['刘慈欣'], publisher: '重庆出版社', pubdate: new Date(1_262_304_000_000),
    isbn: '9787536692930', tags: ['科幻'], comments: '完整简介'.repeat(20), formats: ['EPUB'], hasCover: true,
  }));
  assert.equal(complete.score, 100);
  assert.equal(complete.grade, 'excellent');
  const invalid = evaluateBook(makeBook({ isbn: '9780000000000' }));
  assert.ok(invalid.issues.some(issue => issue.rule === 'invalidISBN'));
  assert.equal(invalid.points.isbn, 3);
});

test('ISBN checksums', () => {
  assert.equal(isInvalidISBN('978-7-5366-9293-0'), false);
  assert.equal(isInvalidISBN('0-306-40615-2'), false);
  assert.equal(isInvalidISBN('080442957X'), false);
  assert.equal(isInvalidISBN('9787536692931'), true);
  assert.equal(isInvalidISBN('97875366'), true);
  assert.equal(isInvalidISBN('ISBN9787536692930'), true);
});

test('Calibre records map onto rule fields', () => {
  const book = bookFromCalibre(7, {
    title: 'T', authors: ['A'], publisher: null, pubdate: '2010-01-01T00:00:00+00:00',
    identifiers: { isbn: '9787536692930', douban: '1' }, tags: ['x'], languages: ['zho'],
    comments: '<p>c</p>', formats: ['EPUB'], cover: '/get/cover/7/library',
  });
  assert.equal(book.isbn, '9787536692930');
  assert.equal(book.hasCover, true);
  assert.ok(book.pubdate instanceof Date);
  assert.equal(bookFromCalibre(8, { title: 'T' }).hasCover, false);
});

test('the default catalog matches CalibreMate', () => {
  const catalog = ruleCatalog();
  assert.equal(catalog.rules.length, 18, '15 CalibreMate rules plus seriesFromTitle, boxsetTitle and periodical');
  assert.equal(catalog.ruleVersion, '2.2');
  assert.equal(catalog.customized, false);
  assert.equal(catalog.score.dimensions.reduce((sum, d) => sum + d.maximum, 0), 100);
});

test('rule levels and word lists come from settings', () => {
  const english = makeBook({ title: 'Clean Code', authors: ['Robert C. Martin'], publisher: 'Prentice Hall', languages: ['eng'] });
  assert.ok(rules(english).includes('nonChinese'));
  const allowEnglish = createRules({ languages: ['zho', 'eng'] });
  assert.equal(allowEnglish.evaluate(english).verdict, 'ok');
  assert.notEqual(allowEnglish.version, '2.2');

  const off = createRules({ levels: { tagSpam: 'off' } });
  const spam = makeBook({ tags: ['免费送书', '技术'] });
  assert.equal(off.evaluate(spam).verdict, 'ok');
  assert.equal(off.suggestedFix(spam), null);

  const reviewOnly = createRules({ levels: { japanese: 'review' } });
  assert.equal(reviewOnly.evaluate(makeBook({ publisher: '集英社' })).verdict, 'review');

  const words = createRules({ spamKeywords: ['水印'], badPublishers: ['某出版社'] });
  assert.deepEqual(words.suggestedFix(makeBook({ tags: ['水印站', '免费'] })), { tags: ['免费'] });
  assert.ok(words.evaluate(makeBook()).issues.some(i => i.rule === 'badPublisher'));
});

test('invalid settings fall back to the defaults', () => {
  const r = createRules({ levels: { nope: 'off', japanese: 'maybe' }, spamKeywords: 'x', languages: [' ZHO ', 3] });
  assert.deepEqual(r.options.levels, {});
  assert.ok(r.options.spamKeywords.includes('微信'));
  assert.deepEqual(r.options.languages, ['zho']);
  assert.equal(createRules({ levels: { nope: 'off' }, spamKeywords: 'x' }).customized, false);
});

test('duplicates by ISBN and by title and author', () => {
  const books = [
    makeBook({ id: 1, title: '三体', authors: ['刘慈欣'], isbn: '9787536692930' }),
    makeBook({ id: 2, title: '三体（精装）', authors: ['刘慈欣'], isbn: '978-7-5366-9293-0' }),
    makeBook({ id: 3, title: '红楼梦', authors: ['曹雪芹'] }),
    makeBook({ id: 4, title: '红楼梦', authors: ['曹雪芹'] }),
    makeBook({ id: 5, title: '红楼梦', authors: ['高鹗'] }),
    makeBook({ id: 6, title: '三体全集（套装共3册）', authors: ['刘慈欣'], isbn: '9787536692930' }),
    makeBook({ id: 7, title: '明朝那些事儿（第一部）', authors: ['当年明月'] }),
    makeBook({ id: 8, title: '明朝那些事儿（第二部）', authors: ['当年明月'] }),
  ];
  const { evidence, groups } = findDuplicates(books);
  assert.equal(evidence.get(1).state, 'duplicate');
  assert.equal(evidence.get(3).state, 'possible');
  assert.equal(evidence.has(5), false);
  assert.equal(evidence.has(6), false, 'boxsets stay out of duplicate groups');
  assert.equal(evidence.has(7), false, 'volumes of one series are not duplicates');
  assert.deepEqual(groups.map(g => [g.kind, g.ids]), [['isbn', [1, 2]], ['title', [1, 2]], ['title', [3, 4]]]);
  const r = createRules();
  const result = r.evaluate(books[2], { duplicate: evidence.get(3) });
  assert.ok(result.issues.some(i => i.rule === 'duplicate'));
  assert.equal(result.points.duplicate, 5);
  assert.equal(createRules({ levels: { duplicate: 'off' } }).evaluate(books[2], { duplicate: evidence.get(3) }).points.duplicate, 10);
});

test('series from title and boxset titles', () => {
  const r = createRules();
  const vol = makeBook({ title: '明朝那些事儿（第三部）' });
  assert.deepEqual(r.evaluate(vol).issues.map(i => [i.rule, i.detail]), [['seriesFromTitle', '明朝那些事儿 #3']]);
  assert.deepEqual(r.suggestedFix(vol), { series: '明朝那些事儿', seriesIndex: 3 });
  assert.equal(r.evaluate({ ...vol, series: '明朝那些事儿', seriesIndex: 3 }).verdict, 'ok', 'a book with a series is left alone');
  const box = makeBook({ title: '三体全集（套装共3册）' });
  assert.deepEqual(r.evaluate(box).issues.map(i => i.rule), ['boxsetTitle']);
  assert.equal(r.suggestedFix(box), null, 'boxsets get no series guess');
  assert.equal(r.evaluate(makeBook({ title: '三体全集（套装共3册）', tags: ['cm_boxset'] })).verdict, 'ok', 'tagged boxsets are routed already');
  assert.equal(createRules({ levels: { seriesFromTitle: 'off', boxsetTitle: 'off' } }).evaluate(box).verdict, 'ok');
});

test('periodicals are flagged for review and keep their issue marker', () => {
  const r = createRules();
  const issue = makeBook({ title: '《环球科学》2019年03月号', authors: ['环球科学'] });
  assert.deepEqual(r.evaluate(issue).issues.map(i => [i.rule, i.detail]), [['periodical', '2019年03月号']]);
  assert.equal(r.evaluate(issue).verdict, 'review');
  const special = makeBook({ title: '时间始于宇宙之前（〈环球科学〉时间专刊）' });
  assert.deepEqual(r.evaluate(special).issues.map(i => i.rule), ['periodical'], 'no title cleanup that drops the special-issue marker');
  assert.equal(r.suggestedFix(special), null);
  assert.equal(r.evaluate(makeBook({ title: '人类传奇', authors: ['《环球科学》杂志社'] })).verdict, 'ok', 'a magazine publisher alone is not a periodical');
  assert.equal(r.evaluate(makeBook({ title: '某书', tags: ['杂志'] })).issues[0].rule, 'periodical');
  assert.equal(createRules({ levels: { periodical: 'off' } }).evaluate(issue).verdict, 'ok');
});

test('title cleanup does not repeat a volume count already in the title', () => {
  assert.equal(cleanTitle('译文纪实大套装·2020版（套装共39册）【囊括普利策奖非虚构图书、NHK采访组一手资料等译文纪实系列作品共计39部】'), '译文纪实大套装·2020版（套装共39册）');
  assert.equal(cleanTitle('某某文集【收录作者全部作品共计12部，精装典藏】'), '某某文集（12部）', 'a count from the blurb is still kept when the title has none');
});

test('title cleanup keeps the qualifier of an edition note', () => {
  assert.equal(cleanTitle('深入理解计算机系统（原书第3版）'), '深入理解计算机系统（原书第3版）');
  assert.equal(cleanTitle('代码大全（第2版）'), '代码大全（第2版）');
});

test('a digit-only title is not a Japanese title', () => {
  const r = createRules();
  assert.equal(r.evaluate(makeBook({ title: '1984', authors: ['乔治·奥威尔'] })).verdict, 'ok');
  assert.equal(r.evaluate(makeBook({ title: 'ハリー・ポッター', authors: ['x'] })).issues.some(i => i.rule === 'japanese'), true);
});

test('the library audit lists book ids per rule', async () => {
  const { auditLibrary } = await import('../src/application/audit.mjs');
  const raw = { 1: { title: '《环球科学》2019年03月号', authors: ['环球科学'], tags: [], languages: ['zho'] }, 2: { title: '红楼梦', authors: ['曹雪芹'], tags: ['免费送书'], languages: ['zho'] } };
  const client = { async search(_l, { offset }) { return { total: 2, ids: offset ? [] : [1, 2] }; }, async books(_l, ids) { return Object.fromEntries(ids.map(i => [String(i), raw[i]])); } };
  const result = await auditLibrary(client, createRules(), { libraryId: 'lib' });
  assert.deepEqual(result.idsByRule.periodical, [1]);
  assert.deepEqual(result.idsByRule.tagSpam, [2]);
});
