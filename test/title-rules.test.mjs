// Cases mirror calibre-app Tests: CalibreMateDomainTests/SeriesVolumeParserTests.swift,
// CalibreMateIntegrationTests/BoxsetDetectorTests.swift, DuplicateFingerprintTests.swift,
// SeriesVolumeDetectorTests.swift, plus the title-level parts of
// DuplicateGroupClassificationTests.swift and DuplicateCandidateGroupingTests.swift.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DUPLICATE_EXCLUSION_PATTERN, EDITION_EXCLUSION_PATTERN, STRONG_BOXSET_PATTERN, WEAK_BOXSET_PATTERN,
  ambiguousTerminalHint, amazonProductKey, analyzeSeriesVolumes, areDistinctVolumes, authorKey, boxsetMatch,
  boxsetOcrSnippet, classifyBoxset, complementaryGroupingKey, complementaryPartKey, groupSimilarityPercent,
  hasConflictingStructuredTitles, hasDistinctAmazonProductIdentifiers, isCollectionOrSpecialEdition,
  isExcludedCollectionTitle, isbnKey, needsBoxsetOcr, normalizedTitle, parseNumber, parseSeriesVolume,
  seriesGroupingKey, similarity, strongBoxsetHits, titleAuthorKey, trimBase, volumeMarker,
} from '../src/domain/title-rules.mjs';

const book = (title, patch = {}) => ({ title, authors: ['某作者'], isbn: null, ...patch });
const kind = (items) => analyzeSeriesVolumes(items).kind;

// MARK: SeriesVolumeParserTests

test('parseNumber handles Arabic, full-width and Chinese numerals', () => {
  assert.equal(parseNumber('3'), 3);
  assert.equal(parseNumber('３'), 3);
  assert.equal(parseNumber('三'), 3);
  assert.equal(parseNumber('十'), 10);
  assert.equal(parseNumber('十一'), 11);
  assert.equal(parseNumber('二十'), 20);
  assert.equal(parseNumber('零'), null);
  assert.equal(parseNumber(''), null);
});

test('辑 unit', () => {
  assert.deepEqual(parseSeriesVolume('蒋勋说红楼梦（第四辑）'),
    { seriesName: '蒋勋说红楼梦', index: 4, marker: '第四辑', confidence: 'high' });
  assert.equal(parseSeriesVolume('蒋勋说红楼梦（第四輯）')?.index, 4);
  assert.equal(parseSeriesVolume('蒋勋说红楼梦 第 4 辑')?.index, 4);
  // ICU `\s` includes U+3000.
  assert.equal(parseSeriesVolume('蒋勋说红楼梦　第　4　辑')?.index, 4);
});

test('卷 and 册 units', () => {
  assert.equal(parseSeriesVolume('明朝那些事儿 第3卷')?.index, 3);
  assert.equal(parseSeriesVolume('史记 卷一')?.index, 1);
  assert.equal(parseSeriesVolume('唐诗三百首 第二册')?.index, 2);
});

test('上中下 markers', () => {
  assert.equal(parseSeriesVolume('活着（上卷）')?.index, 1);
  assert.equal(parseSeriesVolume('太平洋战场的胜利（中卷）：轰炸日本')?.index, 2);
  assert.equal(parseSeriesVolume('活着（下）')?.index, 3);
});

test('English volume markers', () => {
  assert.equal(parseSeriesVolume('The Lord of the Rings Vol. 2')?.index, 2);
  assert.equal(parseSeriesVolume('Dune Book 1')?.index, 1);
  assert.equal(parseSeriesVolume('Wheel of Time Part 3')?.index, 3);
});

test('trailing Roman numerals', () => {
  assert.equal(parseSeriesVolume('我爱问连岳 I')?.index, 1);
  assert.equal(parseSeriesVolume('我爱问连岳 II')?.index, 2);
  assert.equal(parseSeriesVolume('我爱问连岳 IV')?.index, 4);
  assert.equal(parseSeriesVolume('我爱问连岳 IV')?.seriesName, '我爱问连岳');
});

test('CJK-adjacent trailing Roman numerals', () => {
  assert.equal(parseSeriesVolume('我爱问连岳I')?.index, 1);
  assert.equal(parseSeriesVolume('我爱问连岳Ⅰ')?.index, 1);
  assert.equal(parseSeriesVolume('我爱问连岳Ⅱ')?.index, 2);
  assert.equal(parseSeriesVolume('我爱问连岳Ⅳ')?.index, 4);
  assert.equal(parseSeriesVolume('我爱问连岳Ⅳ')?.seriesName, '我爱问连岳');
});

test('false positives yield no hint', () => {
  assert.equal(parseSeriesVolume('Python 编程 第2版'), null);
  assert.equal(parseSeriesVolume('2024年度报告'), null);
  assert.equal(parseSeriesVolume('在路上'), null);
  assert.equal(parseSeriesVolume('活着（精装）'), null);
  assert.equal(parseSeriesVolume('ASCII'), null);
});

test('ambiguous terminal hints are group-only', () => {
  for (const [title, index, series] of [
    ['射鵰英雄傳一', 1, '射鵰英雄傳'], ['鹿鼎記五', 5, '鹿鼎記'],
    ['江宁织造 上', 1, '江宁织造'], ['江宁织造 下', 3, '江宁织造'],
  ]) {
    assert.equal(parseSeriesVolume(title), null, title);
    const hint = ambiguousTerminalHint(title);
    assert.equal(hint?.index, index, title);
    assert.equal(hint?.seriesName, series, title);
    assert.equal(hint?.confidence, 'low', title);
  }
});

test('ambiguous terminal hints reject ordinary titles', () => {
  for (const title of ['在路上', '大江大海一九四九', '生于一九八四', '星期五', '唯一', '不二', '不三']) {
    assert.equal(ambiguousTerminalHint(title), null, title);
  }
});

test('bracketed numeral has medium confidence', () => {
  const hint = parseSeriesVolume('红楼梦（一）');
  assert.equal(hint?.index, 1);
  assert.equal(hint?.confidence, 'medium');
});

// MARK: BoxsetDetectorTests

test('strong title hit is high confidence without OCR', () => {
  const detection = classifyBoxset('三体全集（套装共3册）');
  assert.equal(detection?.confidence, 'high');
  assert.ok(detection.titleReasons.includes('全集'));
  assert.equal(detection.ocrSnippet, null);
});

test('strong numeric patterns hit', () => {
  for (const title of ['史记（全10册）', '资治通鉴 共20册', '明朝那些事儿典藏套装']) {
    assert.equal(classifyBoxset(title)?.confidence, 'high', title);
  }
});

test('weak title alone is not a candidate', () => {
  assert.equal(classifyBoxset('福尔摩斯探案典藏'), null);
  assert.equal(classifyBoxset('普通的一本书'), null);
});

test('weak title plus OCR is medium confidence', () => {
  assert.deepEqual(classifyBoxset('福尔摩斯探案典藏', { ocrText: '典藏套装\n全4册' }),
    { confidence: 'medium', titleReasons: ['典藏'], ocrSnippet: '典藏套装' });
});

test('OCR only is low confidence', () => {
  const detection = classifyBoxset('银河系漫游指南', { ocrText: '五部曲 全5册 合集' });
  assert.equal(detection?.confidence, 'low');
  assert.deepEqual(detection.titleReasons, []);
  assert.notEqual(detection.ocrSnippet, null);
});

test('reliable multi-spine evidence creates a low-confidence candidate', () => {
  const spineEvidence = { bookCount: 3, recognizedTitles: ['第一册', '第二册', '第三册'], confidence: 0.88, reasoning: '' };
  const detection = classifyBoxset('普通书名', { spineEvidence });
  assert.equal(detection?.confidence, 'low');
  assert.deepEqual(detection.titleReasons, []);
});

test('low-confidence spine evidence is not enough', () => {
  const spineEvidence = { bookCount: 3, recognizedTitles: [], confidence: 0.69, reasoning: '遮挡严重' };
  assert.equal(classifyBoxset('普通书名', { spineEvidence }), null);
});

test('spine evidence corroborates a weak title as medium', () => {
  const spineEvidence = { bookCount: 2, recognizedTitles: ['自我激励', '创造财富'], confidence: 0.91, reasoning: '' };
  const detection = classifyBoxset('某作品集', { spineEvidence });
  assert.equal(detection?.confidence, 'medium');
  assert.deepEqual(detection.titleReasons, ['作品集']);
});

test('OCR without boxset markers is not evidence', () => {
  assert.equal(classifyBoxset('银河系漫游指南', { ocrText: '科幻经典 名家推荐' }), null);
});

test('publisher name does not create a 合集 marker', () => {
  const publisher = '浙江出版联合集团';
  assert.deepEqual(strongBoxsetHits(publisher), []);
  assert.equal(boxsetOcrSnippet(publisher), null);
  assert.equal(classifyBoxset('摄影的灵感 2', { ocrText: publisher }), null);
  assert.equal(isCollectionOrSpecialEdition(publisher), false);
  assert.deepEqual(strongBoxsetHits('浙江出版聯合集團'), []);
});

test('鲁迅全集 is a high-confidence candidate', () => {
  // detect(book:) also drops books tagged cm_boxset; tag filtering is not ported.
  const detection = classifyBoxset('鲁迅全集');
  assert.equal(detection?.confidence, 'high');
  assert.ok(detection.titleReasons.includes('全集'));
});

test('needs OCR only when the title is inconclusive', () => {
  assert.equal(needsBoxsetOcr('三体全集'), false);
  assert.equal(needsBoxsetOcr('福尔摩斯探案典藏'), true);
  assert.equal(needsBoxsetOcr('普通的一本书'), true);
});

test('大全集 is not a strong hit', () => {
  assert.equal(classifyBoxset('厚黑学大全集'), null);
  assert.equal(classifyBoxset('演讲与口才:知识大全集'), null);
  assert.equal(classifyBoxset('小学生好词好句好段大全集'), null);
});

test('大全集 with OCR evidence is medium confidence', () => {
  const detection = classifyBoxset('厚黑学大全集', { ocrText: '典藏套装 全6册' });
  assert.equal(detection?.confidence, 'medium');
  assert.deepEqual(detection.titleReasons, ['大全集']);
});

test('duplicate exclusion covers 大全集 and special editions', () => {
  assert.equal(isCollectionOrSpecialEdition('厚黑学大全集'), true);
  assert.equal(isCollectionOrSpecialEdition('时间简史（典藏版）'), true);
  assert.equal(isCollectionOrSpecialEdition('小王子 纪念版'), true);
  assert.equal(classifyBoxset('时间简史（典藏版）'), null);
});

test('English markers hit', () => {
  assert.equal(classifyBoxset('The Complete Works of Shakespeare')?.confidence, 'high');
  assert.notEqual(classifyBoxset('Foundation Boxed Set'), null);
  assert.notEqual(classifyBoxset('FOUNDATION BOXED SET'), null);
  // Swift `boxed?` requires "boxe", so "Box Set" is not a marker there either.
  assert.equal(classifyBoxset('Foundation Box Set'), null);
});

test('raw patterns compile as JS u-flag sources', () => {
  assert.ok(new RegExp(STRONG_BOXSET_PATTERN, 'u').test('鲁迅全集'));
  assert.ok(new RegExp(WEAK_BOXSET_PATTERN, 'u').test('魔戒 Trilogy'));
  assert.ok(new RegExp(EDITION_EXCLUSION_PATTERN, 'u').test('小王子 纪念版'));
  assert.ok(new RegExp(DUPLICATE_EXCLUSION_PATTERN, 'u').test('厚黑学大全集'));
});

// MARK: DuplicateFingerprintTests

test('isbnKey strips separators, converts ISBN-10 and rejects invalid values', () => {
  assert.equal(isbnKey('978-7-53-669293-0'), '9787536692930');
  assert.equal(isbnKey('9787536692930'), '9787536692930');
  assert.equal(isbnKey('0306406152'), '9780306406157');
  assert.equal(isbnKey('3580361949'), null);
  assert.equal(isbnKey('123'), null);
  assert.equal(isbnKey(null), null);
});

test('normalizedTitle drops edition suffixes', () => {
  assert.equal(normalizedTitle('活着（精装）'), normalizedTitle('活着'));
  assert.equal(normalizedTitle('三体 (完整版)'), normalizedTitle('三体'));
});

test('normalizedTitle keeps identity-bearing bracketed subtitles', () => {
  assert.notEqual(normalizedTitle('大手笔是怎样炼成的（实践篇）'), normalizedTitle('大手笔是怎样炼成的（理论篇）'));
});

test('normalizedTitle still drops explicit volume qualifiers', () => {
  assert.equal(normalizedTitle('蒋勋说红楼梦（第四辑）'), normalizedTitle('蒋勋说红楼梦'));
  assert.equal(normalizedTitle('史记（卷一）'), normalizedTitle('史记'));
});

test('similarity', () => {
  assert.equal(similarity('abc', 'abc'), 1);
  assert.ok(similarity('hello', 'hallo') > 0.5);
  assert.equal(groupSimilarityPercent(['hello', 'hallo']), 80);
  assert.equal(groupSimilarityPercent(['单本']), 100);
});

// From DuplicateGroupClassificationTests.
test('Amazon aliases normalize while polluted values are ignored', () => {
  assert.equal(amazonProductKey({ asin: ' b01cjsjy2k ' }), 'B01CJSJY2K');
  assert.equal(amazonProductKey({ 'mobi-asin': 'B01CJSJY2K' }), 'B01CJSJY2K');
  assert.equal(amazonProductKey({ asin: '8499121b-aba7-4233-8036-0296c9746923' }), null);
  assert.equal(amazonProductKey({ asin: '7501435758' }), null);
  assert.equal(amazonProductKey({ asin: 'B１２３４５６７８９' }), null);
  assert.equal(hasDistinctAmazonProductIdentifiers([{ asin: 'B01CJSJY2K' }, { 'mobi-asin': 'b01cjsjy2k' }]), false);
});

test('distinct Amazon identities are compared per book', () => {
  assert.equal(hasDistinctAmazonProductIdentifiers([
    { 'mobi-asin': 'B01CJSJY2K' }, { asin: 'b01e6wqpho' }, {},
  ]), true);
  assert.equal(hasDistinctAmazonProductIdentifiers([
    { asin: 'B06XWS7BJH' }, { 'mobi-asin': 'B06XWD5XDP' }, { 'mobi-asin': 'B06XWR3R64' }, { amazon_cn: 'B06XWS7BJH' },
  ]), true);
  assert.equal(hasDistinctAmazonProductIdentifiers([
    { asin: 'B01CJSJY2K', 'mobi-asin': 'B01E6WQPHO' }, { asin: 'B01CJSJY2K' },
  ]), false);
  assert.equal(hasDistinctAmazonProductIdentifiers([
    { asin: 'B01CJSJY2K', 'mobi-asin': 'B01E6WQPHO' }, { asin: 'B06XWS7BJH' },
  ]), true);
});

// From DuplicateCandidateGroupingTests (sameISBN structured-title guard).
test('structured titles with different subtitles or a bare subtitle conflict', () => {
  assert.equal(hasConflictingStructuredTitles(['编写高质量代码:改善C#程序的157个建议', '编写高质量代码：改善Objective-C程序的61个建议']), true);
  assert.equal(hasConflictingStructuredTitles(['编写高质量代码:改善C#程序的157个建议', '编写高质量代码：改善C#程序的157个建议']), false);
  assert.equal(hasConflictingStructuredTitles(['史蒂夫·乔布斯传（修订版）', '苹果三剑客：史蒂夫·乔布斯传']), true);
  assert.equal(hasConflictingStructuredTitles(['史蒂夫·乔布斯传（修订版）', '苹果三剑客:史蒂夫·乔布斯传']), true);
  assert.equal(hasConflictingStructuredTitles(['刺客信条：黑旗', '刺客信条：黑旗']), false);
  assert.equal(hasConflictingStructuredTitles(['刺客信条：黑旗', '刺客信条：黑旗', '刺客信条：启示录']), true);
  assert.equal(hasConflictingStructuredTitles(['单本']), false);
});

test('author and title-author keys', () => {
  assert.equal(authorKey(['刘一道 著']), '刘一道著');
  assert.equal(authorKey(['David Flanagan', 'X']), 'davidflanagan');
  assert.equal(authorKey([]), '');
  assert.equal(titleAuthorKey('活着（精装）', ['余华']), titleAuthorKey('活着', ['余华']));
  assert.equal(titleAuthorKey('（）', ['余华']), null);
});

test('match keys use NFC like Swift canonical String equality', () => {
  assert.equal(normalizedTitle('Cafe\u0301'), normalizedTitle('Caf\u00e9'));
  assert.equal(similarity('Cafe\u0301', 'Caf\u00e9'), 1);
});

// MARK: SeriesVolumeDetectorTests

test('bracketed 上中下 markers', () => {
  assert.equal(volumeMarker('活着（上）').volume, 1);
  assert.equal(volumeMarker('活着（中）').volume, 2);
  assert.equal(volumeMarker('活着（下）').volume, 3);
});

test('volume with unit and base extraction', () => {
  const marker = volumeMarker('太平洋战场的胜利（中卷）：轰炸日本');
  assert.equal(marker.volume, 2);
  assert.equal(marker.baseTitle, '太平洋战场的胜利');
  assert.equal(marker.evidence, 'explicit');
});

test('辑 volume unit markers', () => {
  assert.equal(volumeMarker('蒋勋说红楼梦（第四辑）').volume, 4);
  assert.equal(volumeMarker('蒋勋说红楼梦 第 4 辑').volume, 4);
  assert.equal(volumeMarker('蒋勋说红楼梦（第四輯）').volume, 4);
  assert.equal(volumeMarker('蒋勋说红楼梦（第四辑）').baseTitle, '蒋勋说红楼梦');
});

test('辑 series classification', () => {
  assert.deepEqual(analyzeSeriesVolumes(['蒋勋说红楼梦（第五辑）', '蒋勋说红楼梦', '蒋勋说红楼梦（第八辑）']),
    { kind: 'seriesVolumes', seriesName: '蒋勋说红楼梦', volumes: [5, null, 8] });
});

test('numeric and Western volumes', () => {
  assert.equal(volumeMarker('明朝那些事儿 第3卷').volume, 3);
  assert.equal(volumeMarker('史记 卷一').volume, 1);
  assert.equal(volumeMarker('The Lord of the Rings Vol. 2').volume, 2);
  assert.equal(volumeMarker('Dune Book 1').volume, 1);
});

test('Roman numeral volumes', () => {
  assert.deepEqual(analyzeSeriesVolumes(['我爱问连岳 I', '我爱问连岳 IV', '我爱问连岳 II']),
    { kind: 'seriesVolumes', seriesName: '我爱问连岳', volumes: [1, 4, 2] });
  assert.deepEqual(analyzeSeriesVolumes(['我爱问连岳Ⅰ', '我爱问连岳Ⅲ', '我爱问连岳Ⅳ', '我爱问连岳Ⅱ']),
    { kind: 'seriesVolumes', seriesName: '我爱问连岳', volumes: [1, 3, 4, 2] });
});

test('complementary hyphen parts are a series', () => {
  assert.deepEqual(analyzeSeriesVolumes(['马未都说收藏-杂项篇', '马未都说收藏-家具篇']),
    { kind: 'seriesVolumes', seriesName: '马未都说收藏', volumes: [null, null] });
});

test('complementary parts reject same-part and containment variants', () => {
  assert.equal(kind(['黑客攻防技术宝典：Web实战篇', '黑客攻防技术宝典:Web实战篇']), 'notSeries');
  assert.equal(kind(['大明王朝的七张面孔：终结篇', '大明王朝的七张面孔：朱元璋+终结篇']), 'notSeries');
});

test('colon prefixes do not create unrelated series', () => {
  assert.equal(kind([
    book('管理：使命、责任、实务', { authors: ['彼得·德鲁克'] }),
    book('管理：从复杂到简单', { authors: ['西蒙·柯林森'] }),
  ]), 'notSeries');
});

test('hyphenated explicit volumes remain a series', () => {
  assert.deepEqual(analyzeSeriesVolumes(['阿鼻劍 - 第01卷', '阿鼻劍 - 第02卷']),
    { kind: 'seriesVolumes', seriesName: '阿鼻劍', volumes: [1, 2] });
});

test('no marker leaves volume null', () => {
  assert.equal(volumeMarker('在路上').volume, null);
  assert.equal(volumeMarker('活着（精装）').volume, null);
  assert.equal(volumeMarker('活着（精装）').baseKey, '活着');
});

test('boxset detection on markers', () => {
  assert.equal(volumeMarker('知行合一王阳明套装（全3册）').isBoxset, true);
  assert.equal(volumeMarker('三体全集 全三册').isBoxset, true);
  assert.equal(isExcludedCollectionTitle('红楼梦合集'), true);
  assert.equal(isExcludedCollectionTitle('史记 典藏版'), true);
  assert.equal(isExcludedCollectionTitle('活着 纪念版'), true);
  assert.equal(volumeMarker('三体').isBoxset, false);
  assert.equal(isExcludedCollectionTitle('大鱼读品系列精选套装（共10册）'), true);
});

test('three-volume series', () => {
  assert.deepEqual(analyzeSeriesVolumes([
    '太平洋战场的胜利（上卷）：麦克阿瑟的归来', '太平洋战场的胜利（中卷）：轰炸日本', '太平洋战场的胜利（下卷）：杀向东京',
  ]), { kind: 'seriesVolumes', seriesName: '太平洋战场的胜利', volumes: [1, 2, 3] });
});

test('edition variants and different works are not a series', () => {
  assert.equal(kind(['三体', '三体（完整版）']), 'notSeries');
  assert.equal(kind(['丰子恺自述：我这一生', '今夜有暴风雪']), 'notSeries');
});

test('ambiguous Chinese numerals require sibling consensus', () => {
  assert.deepEqual(analyzeSeriesVolumes(['射鵰英雄傳一', '射鵰英雄傳二', '射鵰英雄傳三', '射鵰英雄傳四']),
    { kind: 'seriesVolumes', seriesName: '射鵰英雄傳', volumes: [1, 2, 3, 4] });
  assert.equal(kind(['不二', '不三']), 'notSeries');
  assert.equal(kind(['艳阳天一', '艳阳天二']), 'notSeries');
});

test('ambiguous positions use a whitespace boundary', () => {
  assert.deepEqual(analyzeSeriesVolumes(['江宁织造 上', '江宁织造 下']),
    { kind: 'seriesVolumes', seriesName: '江宁织造', volumes: [1, 3] });
  assert.equal(volumeMarker('江宁织造 上').evidence, 'ambiguousPosition');
  assert.equal(volumeMarker('射鵰英雄傳一').evidence, 'ambiguousChineseNumeral');
});

test('series analysis requires the same author', () => {
  assert.equal(kind([
    book('射鵰英雄傳一', { authors: ['甲'] }), book('射鵰英雄傳二', { authors: ['乙'] }), book('射鵰英雄傳三', { authors: ['甲'] }),
  ]), 'notSeries');
});

test('shared valid ISBN corroborates author formatting differences', () => {
  assert.equal(kind([
    book('太平洋战场的胜利（上卷）', { authors: ['作者'], isbn: '9787536692930' }),
    book('太平洋战场的胜利（下卷）', { authors: ['作者 著'], isbn: '9787536692930' }),
  ]), 'seriesVolumes');
});

test('two ambiguous Chinese numerals can use a shared valid ISBN', () => {
  assert.equal(kind([
    book('艷陽天二', { authors: ['浩然'], isbn: '9787020049004' }),
    book('艷陽天三', { authors: ['浩然'], isbn: '9787020049004' }),
  ]), 'seriesVolumes');
});

test('ISBN confirmation must belong to volume-bearing members', () => {
  assert.equal(kind([
    book('史记故事一', { authors: ['司马迁'], isbn: '9787536692930' }),
    book('史记故事 第2卷', { authors: ['司马迁'] }),
    book('史记故事', { authors: ['司马迁'], isbn: '9787536692930' }),
  ]), 'notSeries');
  assert.equal(kind([
    book('史记故事一', { authors: ['司马迁'], isbn: '9787536692930' }),
    book('史记故事 第2卷', { authors: ['司马迁'], isbn: '9787536692930' }),
  ]), 'seriesVolumes');
});

test('different ambiguous bases are not a series', () => {
  assert.equal(kind(['射鵰英雄傳一', '鹿鼎記二', '香港三部曲三']), 'notSeries');
});

test('a single numbered member is not a series', () => {
  assert.equal(kind(['活着', '活着 下卷']), 'notSeries');
});

// MARK: title-level parts of the group builder tests

test('real-library bare-suffix volumes classify as series', () => {
  for (const [author, isbn, titles, volumes] of [
    ['金庸', '9787108012586', ['射鵰英雄傳一', '射鵰英雄傳二', '射鵰英雄傳三', '射鵰英雄傳四'], [1, 2, 3, 4]],
    ['金庸', '9787108006691', ['鹿鼎記二', '鹿鼎記三', '鹿鼎記四', '鹿鼎記五'], [2, 3, 4, 5]],
    ['施叔青', '9787539939469', ['香港三部曲一', '香港三部曲二', '香港三部曲三'], [1, 2, 3]],
    ['吴蔚', '9787516216019', ['江宁织造 上', '江宁织造 下'], [1, 3]],
    ['浩然', '9787020049004', ['艷陽天二', '艷陽天三'], [2, 3]],
  ]) {
    const result = analyzeSeriesVolumes(titles.map(title => book(title, { authors: [author], isbn })));
    assert.equal(result.kind, 'seriesVolumes', titles.join(', '));
    assert.deepEqual(result.volumes, volumes);
  }
});

test('distinct-ISBN Roman volumes and a different-author member', () => {
  assert.deepEqual(analyzeSeriesVolumes([
    book('我爱问连岳Ⅰ', { isbn: '9787506339681' }), book('我爱问连岳Ⅲ', { isbn: '9787506347440' }),
    book('我爱问连岳Ⅳ', { isbn: '9787506339681' }), book('我爱问连岳Ⅱ', { isbn: '9787506339681' }),
  ]).volumes, [1, 3, 4, 2]);
  const sameAuthor = ['长篇系列一', '长篇系列二', '长篇系列三'].map(title => book(title, { authors: ['作者甲'] }));
  assert.equal(kind(sameAuthor), 'seriesVolumes');
  assert.equal(kind([...sameAuthor, book('长篇系列四', { authors: ['作者乙'] })]), 'notSeries');
});

test('complementary parts: grouping keys and real libraries', () => {
  const maWeidu = ['陶瓷篇', '杂项篇', '家具篇', '玉器篇'].map(part => book(`马未都说收藏-${part}`, { authors: ['马未都'] }));
  assert.deepEqual(analyzeSeriesVolumes(maWeidu).seriesName, '马未都说收藏');
  assert.equal(complementaryGroupingKey('马未都说收藏-杂项篇'), '马未都说收藏');
  assert.equal(seriesGroupingKey('马未都说收藏-杂项篇'), '马未都说收藏杂项篇');
  assert.equal(complementaryPartKey('R的极客理想——量化投资篇'), '量化投资篇');
  assert.equal(complementaryGroupingKey('R的极客理想——量化投资篇'), 'r的极客理想');
  assert.equal(kind([book('R的极客理想——量化投资篇'), book('R的极客理想——高级开发篇')]), 'seriesVolumes');
  assert.equal(complementaryPartKey('蒋勋说红楼梦（第八辑）'), null);
});

test('numbered and plain titles share a grouping key', () => {
  assert.equal(seriesGroupingKey('蒋勋说红楼梦（第八辑）'), '蒋勋说红楼梦');
  assert.equal(seriesGroupingKey('蒋勋说红楼梦'), '蒋勋说红楼梦');
  assert.equal(seriesGroupingKey('（）'), null);
  assert.equal(trimBase(' 《太平洋战场的胜利》：'), '太平洋战场的胜利');
});

test('areDistinctVolumes', () => {
  assert.equal(areDistinctVolumes('我爱问连岳 I', '我爱问连岳 II'), true);
  assert.equal(areDistinctVolumes('我爱问连岳 I', '我爱问连岳 I'), false);
  assert.equal(areDistinctVolumes('活着(精装)', '活着'), false);
  assert.equal(areDistinctVolumes('马未都说收藏-杂项篇', '马未都说收藏-家具篇'), true);
  // Two bare numerals need a shared ISBN when only two books are compared.
  assert.equal(areDistinctVolumes('艷陽天二', '艷陽天三'), false);
  assert.equal(areDistinctVolumes(
    book('艷陽天二', { authors: ['浩然'], isbn: '9787020049004' }),
    book('艷陽天三', { authors: ['浩然'], isbn: '9787020049004' }),
  ), true);
});

// MARK: real-library cases

test('real library: edition qualifier collides, subtitles stay distinct', () => {
  assert.equal(normalizedTitle('活着(精装)'), normalizedTitle('活着'));
  assert.equal(titleAuthorKey('活着(精装)', ['余华']), '活着|余华');
  assert.notEqual(normalizedTitle('大手笔是怎样炼成的(实践篇)'), normalizedTitle('大手笔是怎样炼成的'));
  assert.equal(areDistinctVolumes('大手笔是怎样炼成的（实践篇）', '大手笔是怎样炼成的（理论篇）'), false);
});

test('real library: boxset tiers', () => {
  const full = boxsetMatch('三体全集（套装共3册）');
  assert.equal(full.strong, true);
  assert.equal(full.marker, '全集');
  assert.deepEqual(full.strongHits, ['全集', '套装', '共3册']);
  assert.deepEqual(boxsetMatch('厚黑学大全集'), {
    strong: false, weak: true, specialEdition: false, excludedFromDuplicates: true,
    marker: '大全集', strongHits: [], weakHits: ['大全集'],
  });
  assert.deepEqual(boxsetMatch('时间简史（典藏版）'), {
    strong: false, weak: true, specialEdition: true, excludedFromDuplicates: true,
    marker: '典藏', strongHits: [], weakHits: ['典藏'],
  });
  assert.equal(boxsetMatch('活着').marker, null);
});

test('real library: series volume hints', () => {
  assert.deepEqual(parseSeriesVolume('明朝那些事儿（第三部）'),
    { seriesName: '明朝那些事儿', index: 3, marker: '第三部', confidence: 'high' });
  assert.deepEqual(parseSeriesVolume('Harry Potter Vol. 2'),
    { seriesName: 'Harry Potter', index: 2, marker: 'Vol. 2', confidence: 'high' });
  assert.equal(parseSeriesVolume('香港三部曲'), null);
});

test('periodicalMatch finds issues, special issues and periodical tags', async () => {
  const { periodicalMatch } = await import('../src/domain/title-rules.mjs');
  for (const [title, marker] of [
    ['《环球科学》2019年03月号', '2019年03月号'], ['读者 2016年第3期', '2016年第3期'], ['半月谈2016年1月上半月刊', '2016年1月上半月刊'],
    ['时间始于宇宙之前（〈环球科学〉时间专刊）', '〈环球科学〉时间专刊'], ['三联生活周刊：专题', '三联生活周刊'], ['《读者》2019年合订本', '合订本'],
    ['Nature Vol. 591, No. 7849', 'Vol. 591, No. 7849'], ['The Economist [2025-02-08]', '[2025-02-08]'],
  ]) assert.equal(periodicalMatch(title)?.marker, marker, title);
  for (const title of ['人类传奇：我们从何而来', '《科学美国人》10年精选第一辑', '开国大典：1949年10月1日', '黄埔军校第一期', '期刊编辑学概论', '周刊编辑手记', '2019年中国经济形势分析', '明朝那些事儿（第三部）']) {
    assert.equal(periodicalMatch(title), null, title);
  }
  assert.deepEqual(periodicalMatch('某书', ['Magazine']), { marker: 'Magazine', by: 'tag' });
});
