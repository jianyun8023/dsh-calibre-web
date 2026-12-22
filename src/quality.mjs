// Book-quality screening rules ported from CalibreMate (calibre-app):
// Sources/CalibreMateDomain/BookQualityEvaluator.swift, BookTitleCleanup.swift,
// BookQualityResult.swift and CalibreFieldValidation.swift, rule version 2.
// The defaults stay aligned with the Swift source so both tools agree on
// verdicts and scores; change RULE_VERSION together with the rules. Settings
// can change rule levels and word lists; `createRules` applies them.
import { createHash } from 'node:crypto';
import { analyzeSeriesVolumes, boxsetMatch, hasConflictingStructuredTitles, isbnKey as normalizedIsbnKey,
  isExcludedCollectionTitle, parseSeriesVolume, periodicalMatch, titleAuthorKey } from './title-rules.mjs';

export const RULE_VERSION = 2;
// Plugin rules beyond CalibreMate's evaluator (series from title, boxset titles).
export const EXTENSION_VERSION = 2;
export const BOXSET_TAG = 'cm_boxset';

const LEVELS = { delete: '待删除', fix: '待修正', review: '待复核', ok: '合格' };

export const RULES = [
  ['spamEmail', 'delete', '作者/出版社含邮箱'],
  ['spamPromo', 'delete', '垃圾推广信息'],
  ['spamName', 'delete', '垃圾作者/出版社名'],
  ['badPublisher', 'delete', '低质出版源'],
  ['japanese', 'delete', '日系内容'],
  ['adult', 'delete', '色情/成人内容'],
  ['nonChinese', 'delete', '非中文书籍'],
  ['tagSpam', 'fix', '标签含推广水印'],
  ['urlPublisher', 'fix', '出版社为网址'],
  ['sourceSiteTag', 'fix', '标签含来源站水印'],
  ['titleCleanup', 'fix', '标题含无用描述（建议清理）'],
  ['metadataGap', 'review', '元数据缺失'],
  ['invalidISBN', 'review', 'ISBN 无效'],
  ['invalidYear', 'review', '出版年份异常'],
  ['duplicate', 'review', '疑似重复'],
  // Plugin extensions, built on CalibreMate's SeriesVolumeParser and BoxsetKeywords.
  ['seriesFromTitle', 'fix', '书名含卷次但未设丛书'],
  ['boxsetTitle', 'review', '疑似套装书'],
  ['periodical', 'review', '期刊/杂志'],
].map(([id, level, label]) => ({ id, level, label }));

const RULE_BY_ID = new Map(RULES.map(rule => [rule.id, rule]));

const DIMENSIONS = [
  ['identity', '书名与作者', 20], ['isbn', 'ISBN', 15], ['cover', '封面', 10],
  ['description', '简介', 15], ['tags', '标签', 10], ['publication', '出版信息', 10],
  ['duplicate', '重复风险', 10], ['language', '语言', 5], ['formats', '书籍格式', 5],
].map(([id, label, maximum]) => ({ id, label, maximum }));

const GRADES = [
  [39, 'critical', '严重'], [59, 'poor', '较差'], [79, 'fair', '一般'],
  [89, 'good', '良好'], [100, 'excellent', '优秀'],
];

// MARK: rule data (defaults verbatim from the Swift source)

/** Word lists and switches a user can change in Settings. */
export const DEFAULT_RULE_OPTIONS = Object.freeze({
  levels: Object.freeze({}),
  languages: Object.freeze(['zho', 'chi']),
  spamKeywords: Object.freeze(['关注', '微信', '送书', '公众号', '书舍', '书群', '免费', '加群', '扫码', 'QQ群']),
  spamNames: Object.freeze(['administer', 'administrator', 'admin', '未知']),
  badPublishers: Object.freeze(['epub掌上书苑', 'Unknown', 'calibre', 'COAY.COM']),
  sourceSiteTags: Object.freeze(['汇书网']),
  adultTags: Object.freeze(['18禁', '成人', '色情', 'エロ', 'r18', 'r-18', 'adult', 'erotica', 'hentai', 'nsfw']),
  japanesePublishers: Object.freeze(['株式会社', '集英社', '講談社', '小学館', '角川', 'KADOKAWA',
    'スクウェア・エニックス', '白泉社', 'MediaFactory']),
  japaneseAuthors: Object.freeze(['榎宫佑', '伏见司', '西尾维新', '川原砾', '晓佳奈']),
});

export const LIST_OPTIONS = ['languages', 'spamKeywords', 'spamNames', 'badPublishers', 'sourceSiteTags', 'adultTags',
  'japanesePublishers', 'japaneseAuthors'];
const LEVEL_VALUES = new Set(['delete', 'fix', 'review', 'off']);
const lightNovelTitles = ['no game no life', 'sword art online', 're:zero', 'overlord'];
const japaneseKeywords = ['コミック', 'マンガ', 'ライトノベル'];

// ICU `\d` matches any decimal digit, hence `\p{Nd}` with the `u` flag.
const emailRegex = /[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9.-]+/u;
const chineseRegex = /[\u4e00-\u9fff]/u;
const kanaRegex = /[\u3040-\u309f\u30a0-\u30ff]/u;
// A title of kana (and digits); the check also needs a kana, since CalibreMate's
// pattern alone flags digit-only titles such as 1984. (Plugin fix.)
const katakanaTitleRegex = /^[\u30a0-\u30ff\u3040-\u309fー・\s\p{Nd}]+$/u;
const digitsOnlyRegex = /^\p{Nd}+$/u;
const urlPublisherRegex = /^(https?:\/\/|www\.)/iu;

const segmenter = new Intl.Segmenter();
// Swift counts and slices Characters (grapheme clusters).
const graphemes = (s) => Array.from(segmenter.segment(s), part => part.segment);
const length = (s) => graphemes(s).length;
const prefix = (s, n) => graphemes(s).slice(0, n).join('');

// MARK: title cleanup

const openingBrackets = new Set(['【', '[', '（', '(']);
const closingToOpening = new Map([['】', '【'], [']', '['], ['）', '（'], [')', '(']]);
const NUM = '\\p{Nd}一二三四五六七八九十百千';
const preserveRegex = new RegExp([
  '.{2,6}篇',
  '[上中下、]+[册本卷部辑集]',
  '套装.*?[册本卷部辑集]',
  '[全共].*?[册本卷部辑集]',
  '\\p{Nd}+[册本卷部辑集]',
  '第.*?[版卷部辑集]',
  `[${NUM}]+[-~—～][${NUM}]+`,
  '\\p{Nd}{4}[-~—～]\\p{Nd}{4}',
].join('|'), 'u');
const structuralPrefixRegex = new RegExp([
  `套装(?:共|全)?[${NUM}]+[册本卷部辑集]`,
  `[全共][${NUM}]+[册本卷部辑集]`,
  `[${NUM}]+[-~—～][${NUM}]+[册本卷部辑集]`,
  '[上中下、]+[册本卷部辑集]',
  '\\p{Nd}+[册本卷部辑集]',
  // Plugin change: keep the qualifier in 原书第3版 (the original's edition, not this one's).
  '(?:原书|原著|中文|修订|增订)?第[^，。；;:：]{0,12}?[版卷部辑集]',
].join('|'), 'u');
const leadingDigitsRegex = /^\p{Nd}{4,}$/u;

function normalizeComparable(value) {
  return value.normalize('NFKC').replace(/[【】[\]（）()]/gu, '').replace(/[·・\s_]+/gu, '').toLowerCase();
}

function stripFilenameMetadata(title, authors) {
  const parts = title.split('_').map(part => part.trim()).filter(Boolean);
  if (parts.length < 3 || !leadingDigitsRegex.test(parts[0])) return null;
  const names = authors.map(normalizeComparable).filter(Boolean);
  const last = normalizeComparable(parts.at(-1));
  if (!names.some(name => last === name || last.endsWith(name) || name.endsWith(last))) return null;
  const candidate = parts.slice(1, -1).join('_').trim();
  return length(candidate) > 1 ? candidate : null;
}

function stripBracketWrappers(value) {
  let output = value.trim();
  const chars = graphemes(output);
  if (chars.length && openingBrackets.has(chars[0])) chars.shift();
  if (chars.length && closingToOpening.has(chars.at(-1))) chars.pop();
  output = chars.join('');
  return output.trim();
}

/**
 * What to keep of a bracketed segment: the segment, a structural fragment
 * extracted from it (`extracted`), or null to drop it.
 */
function preserveBracketSegment(segment) {
  const content = stripBracketWrappers(segment);
  const size = length(content);
  if (size === 0) return null;
  if (size <= 3) return { text: segment };
  const match = content.match(structuralPrefixRegex)?.[0].trim();
  const fragment = match !== undefined && length(match) < 20 ? match : null;
  if (fragment !== null && fragment !== content) return { text: '（' + fragment + '）', extracted: true };
  if (preserveRegex.test(content) && size < 20) return { text: segment };
  return content.endsWith('版') && size < 10 ? { text: segment } : null;
}

/** Returns a cleaned-up title, or the original when nothing was stripped. */
export function cleanTitle(title, authors = []) {
  const base = stripFilenameMetadata(title, authors) ?? title;
  const segments = [];
  const symbols = [];
  let current = '';
  for (const char of graphemes(base)) {
    if (openingBrackets.has(char)) {
      if (symbols.length === 0 && current !== '') {
        segments.push(current);
        current = char;
      } else {
        current += char;
      }
      symbols.push(char);
      continue;
    }
    const expected = closingToOpening.get(char);
    if (expected !== undefined) {
      current += char;
      if (symbols.at(-1) === expected) {
        symbols.pop();
        segments.push(current);
        current = '';
      }
      continue;
    }
    current += char;
  }
  if (symbols.length === 0 || current !== '') segments.push(current);

  let cleaned = '';
  segments.forEach((segment, index) => {
    if (index === 0) { cleaned = segment; return; }
    const preserved = index <= 2 ? preserveBracketSegment(segment) : null;
    // A count pulled out of a long blurb repeats what an earlier bracket already says,
    // e.g. 套装共39册 followed by 【…共计39部】. (Plugin fix; CalibreMate appends it.)
    if (preserved?.extracted && structuralPrefixRegex.test(cleaned)) return;
    if (preserved !== null) cleaned += preserved.text;
  });
  const collapsed = cleaned.replaceAll('"', ' ').replace(/\s+/gu, ' ').trim();
  return collapsed === '' ? base : collapsed;
}

// MARK: field validation

/** Mirrors FieldValidator.validateISBN: true when the value is present and invalid. */
export function isInvalidISBN(isbn) {
  if (!isbn) return false;
  const digits = isbn.replace(/[\s-]/gu, '');
  const allDigits = /^[0-9]*$/.test(digits);
  const isbn10WithX = /^[0-9]{9}[0-9Xx]$/.test(digits);
  if (!allDigits && !isbn10WithX) return true;
  if (digits.length === 10) {
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += (/[Xx]/.test(digits[i]) ? 10 : Number(digits[i])) * (10 - i);
    return sum % 11 !== 0;
  }
  if (digits.length === 13) {
    let sum = 0;
    for (let i = 0; i < 13; i++) sum += Number(digits[i]) * (i % 2 === 0 ? 1 : 3);
    return sum % 10 !== 0;
  }
  return true;
}

function isInvalidYear(year, now) {
  return year < 0 || year > now.getFullYear() + 1;
}

// MARK: book normalization

const strings = (value) => Array.isArray(value) ? value.filter(item => typeof item === 'string') : [];
const optionalString = (value) => typeof value === 'string' ? value : null;

function parseDate(value) {
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Maps one Calibre Content Server `ajax/books` record onto the fields the rules read. */
export function bookFromCalibre(id, raw) {
  const identifiers = raw?.identifiers && typeof raw.identifiers === 'object' ? raw.identifiers : {};
  return {
    id,
    title: optionalString(raw?.title) ?? '',
    authors: strings(raw?.authors),
    publisher: optionalString(raw?.publisher),
    pubdate: parseDate(raw?.pubdate),
    isbn: optionalString(raw?.isbn) ?? optionalString(identifiers.isbn),
    tags: strings(raw?.tags),
    languages: strings(raw?.languages),
    comments: optionalString(raw?.comments),
    formats: strings(raw?.formats),
    hasCover: typeof raw?.cover === 'string' && raw.cover !== '',
    series: optionalString(raw?.series) || null,
    seriesIndex: Number.isFinite(raw?.series_index) ? raw.series_index : null,
  };
}

// MARK: options

const cleanList = (value, fallback, lower = false) => {
  if (!Array.isArray(value)) return [...fallback];
  const items = value.filter(item => typeof item === 'string').map(item => item.trim()).filter(Boolean)
    .map(item => item.slice(0, 80)).map(item => lower ? item.toLowerCase() : item);
  return [...new Set(items)].slice(0, 200);
};

/** Validated copy of user rule options; unknown keys and invalid values fall back to the defaults. */
export function normalizeRuleOptions(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const levels = {};
  for (const [id, level] of Object.entries(source.levels && typeof source.levels === 'object' ? source.levels : {})) {
    if (RULE_BY_ID.has(id) && LEVEL_VALUES.has(level) && level !== RULE_BY_ID.get(id).level) levels[id] = level;
  }
  const options = { levels };
  for (const key of LIST_OPTIONS) {
    options[key] = cleanList(source[key], DEFAULT_RULE_OPTIONS[key], key === 'languages' || key === 'spamNames' || key === 'adultTags');
  }
  return options;
}

const sameList = (a, b) => a.length === b.length && a.every((item, i) => item === b[i]);
const DEFAULT_NORMALIZED = normalizeRuleOptions({});

// MARK: rule set

/**
 * Build the rule set for one configuration. Levels move a rule between
 * delete, fix and review, or switch it off; lists replace the word lists.
 */
export function createRules(input = {}) {
  const o = normalizeRuleOptions(input);
  const customized = Object.keys(o.levels).length > 0 || LIST_OPTIONS.some(key => !sameList(o[key], DEFAULT_NORMALIZED[key]));
  const fingerprint = createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 8);
  const base = `${RULE_VERSION}.${EXTENSION_VERSION}`;
  const version = customized ? `${base}+${fingerprint}` : base;
  const levelOf = (id) => o.levels[id] ?? RULE_BY_ID.get(id).level;
  const on = (id) => levelOf(id) !== 'off';
  const languages = new Set(o.languages);
  const badPublishers = new Set(o.badPublishers);
  const sourceSiteTags = new Set(o.sourceSiteTags);
  const adultTags = new Set(o.adultTags);
  const japaneseAuthors = new Set(o.japaneseAuthors);

  const spamTags = (tags) => tags.filter(tag => o.spamKeywords.some(keyword => tag.includes(keyword)));
  const siteTags = (tags) => tags.filter(tag => sourceSiteTags.has(tag));
  const urlPublisher = (publisher) => publisher != null && urlPublisherRegex.test(publisher);

  function checkSpamInfo(book) {
    // Swift reports at most one of the three spam findings, email first.
    if (on('spamEmail')) {
      for (const author of book.authors) if (emailRegex.test(author)) return ['spamEmail', author];
      if (book.publisher && emailRegex.test(book.publisher)) return ['spamEmail', book.publisher];
    }
    for (const text of [...book.authors, book.publisher ?? '']) {
      const normalized = text.toLowerCase();
      if (on('spamName') && o.spamNames.some(keyword => normalized.includes(keyword))) return ['spamName', prefix(text, 20)];
      if (on('spamPromo') && o.spamKeywords.some(keyword => text.includes(keyword))) return ['spamPromo', prefix(text, 20)];
    }
    return null;
  }

  function checkBadPublisher(book) {
    const publisher = book.publisher?.trim();
    if (!publisher) return null;
    return badPublishers.has(publisher) || digitsOnlyRegex.test(publisher) ? ['badPublisher', publisher] : null;
  }

  function checkJapanese(book) {
    const publisher = book.publisher ?? '';
    if (o.japanesePublishers.some(keyword => publisher.includes(keyword))) return ['japanese', publisher];
    const authors = book.authors.filter(author => japaneseAuthors.has(author));
    if (authors.length) return ['japanese', authors.join(', ')];
    const title = book.title;
    const lower = title.toLowerCase();
    if (lightNovelTitles.some(name => lower.includes(name)) || japaneseKeywords.some(keyword => title.includes(keyword)) ||
        title.includes('巻') || (katakanaTitleRegex.test(title) && kanaRegex.test(title))) return ['japanese', title];
    return null;
  }

  function checkAdult(book) {
    const matched = book.tags.map(tag => tag.toLowerCase()).filter(tag => adultTags.has(tag));
    return matched.length ? ['adult', matched.join(', ')] : null;
  }

  function checkLanguage(book) {
    if (book.languages.some(code => languages.has(code.toLowerCase()))) return null;
    const kana = kanaRegex.test(book.title);
    const chinese = chineseRegex.test(book.title) || book.authors.some(author => chineseRegex.test(author));
    // The title-script fallback only speaks for Chinese.
    const chineseAllowed = languages.has('zho') || languages.has('chi');
    if (kana) return languages.has('jpn') ? null : ['nonChinese', prefix(book.title, 20)];
    if (chinese && chineseAllowed) return null;
    return ['nonChinese', book.languages.join(', ')];
  }

  const checks = {
    spam: checkSpamInfo,
    badPublisher: checkBadPublisher,
    japanese: checkJapanese,
    adult: checkAdult,
    nonChinese: checkLanguage,
    tagSpam(book) { const m = spamTags(book.tags); return m.length ? ['tagSpam', m.join(', ')] : null; },
    urlPublisher(book) { return urlPublisher(book.publisher) ? ['urlPublisher', book.publisher] : null; },
    sourceSiteTag(book) { const m = siteTags(book.tags); return m.length ? ['sourceSiteTag', m.join(', ')] : null; },
    titleCleanup(book) { const c = cleanedTitle(book); return c !== book.title ? ['titleCleanup', c] : null; },
    metadataGap(book) { return book.publisher || book.comments || book.tags.length ? null : ['metadataGap', '']; },
    invalidISBN(book) { return book.isbn && isInvalidISBN(book.isbn) ? ['invalidISBN', book.isbn] : null; },
    invalidYear(book, now) {
      if (!book.pubdate) return null;
      const year = book.pubdate.getFullYear();
      return isInvalidYear(year, now) ? ['invalidYear', String(year)] : null;
    },
    seriesFromTitle(book) {
      const hint = seriesHint(book);
      return hint ? ['seriesFromTitle', `${hint.seriesName} #${hint.index}`] : null;
    },
    periodical(book) {
      const match = periodicalMatch(book.title, book.tags);
      return match ? ['periodical', match.marker] : null;
    },
    boxsetTitle(book) {
      if (book.tags.includes(BOXSET_TAG)) return null;
      const match = boxsetMatch(book.title);
      return match.strong ? ['boxsetTitle', match.marker] : null;
    },
  };
  const ORDER = ['spam', 'badPublisher', 'japanese', 'adult', 'nonChinese', 'tagSpam', 'urlPublisher', 'sourceSiteTag',
    'titleCleanup', 'seriesFromTitle', 'metadataGap', 'invalidISBN', 'invalidYear', 'boxsetTitle', 'periodical'];

  /**
   * Evaluate one normalized book. `duplicate` evidence comes from a
   * library-wide scan; without it the duplicate rule is not evaluated.
   */
  function evaluate(book, { now = new Date(), duplicate } = {}) {
    const issues = [];
    for (const key of ORDER) {
      if (key !== 'spam' && !on(key)) continue;
      const found = checks[key](book, now);
      if (found) issues.push({ rule: found[0], level: levelOf(found[0]), detail: found[1] });
    }
    const evidence = on('duplicate') && duplicate && duplicate.state !== 'clear' ? duplicate : null;
    if (evidence) {
      issues.push({ rule: 'duplicate', level: levelOf('duplicate'),
        detail: `${evidence.groupSize} copies · ${Math.round(evidence.confidence * 100)}%` });
    }
    const levels = new Set(issues.map(issue => issue.level));
    const verdict = ['delete', 'fix', 'review'].find(level => levels.has(level)) ?? 'ok';
    const result = score(book, new Set(issues.map(issue => issue.rule)), evidence);
    return { verdict, issues, score: result.total, grade: grade(result.total).id, points: result.points };
  }

  /**
   * Proposed values for the auto-correctable findings whose rules are on, or
   * null. Delete- and review-level findings need a human decision.
   */
  function suggestedFix(book) {
    const fix = {};
    if (on('titleCleanup')) {
      const title = cleanedTitle(book);
      if (title !== book.title) fix.title = title;
    }
    const removable = new Set([...(on('tagSpam') ? spamTags(book.tags) : []), ...(on('sourceSiteTag') ? siteTags(book.tags) : [])]);
    if (removable.size) fix.tags = book.tags.filter(tag => !removable.has(tag));
    if (on('urlPublisher') && urlPublisher(book.publisher)) fix.publisher = '';
    if (on('seriesFromTitle')) {
      const hint = seriesHint(book);
      // Only confident parses are applied without the user typing them in.
      if (hint?.confidence === 'high') { fix.series = hint.seriesName; fix.seriesIndex = hint.index; }
    }
    return Object.keys(fix).length ? fix : null;
  }

  /** Model- and settings-facing description of the effective rules. */
  function catalog() {
    return {
      ruleVersion: version,
      customized,
      source: 'CalibreMate BookQualityEvaluator; seriesFromTitle and boxsetTitle are plugin rules built on CalibreMate SeriesVolumeParser and BoxsetKeywords; periodical is a plugin rule for magazine and journal issues',
      levels: LEVELS,
      verdict: 'The most severe level among a book\'s findings; ok when there are none.',
      rules: RULES.map(rule => ({ ...rule, level: levelOf(rule.id), ...(levelOf(rule.id) !== rule.level ? { defaultLevel: rule.level } : {}),
        ...(rule.id === 'duplicate' ? { note: 'Evaluated only by calibre_audit_library, which scans for duplicates.' } : {}) })),
      allowedLanguages: o.languages,
      lists: Object.fromEntries(LIST_OPTIONS.filter(key => key !== 'languages').map(key => [key, o[key]])),
      score: {
        maximum: 100,
        dimensions: DIMENSIONS,
        grades: GRADES.map(([upper, id, label], index) => ({ id, label, min: index ? GRADES[index - 1][0] + 1 : 0, max: upper })),
      },
      autoFix: 'Proposed values exist only for title cleanup, promo or source-site tags, a URL publisher, and a confidently parsed series and index from the title, while those rules are on.',
    };
  }

  return { version, customized, options: o, levelOf, evaluate, suggestedFix, catalog };
}

/**
 * The cleaned title, except that cleanup never removes a periodical's issue
 * marker (时间始于宇宙之前（〈环球科学〉时间专刊）keeps its bracket).
 */
function cleanedTitle(book) {
  const cleaned = cleanTitle(book.title, book.authors);
  return cleaned !== book.title && periodicalMatch(book.title) && !periodicalMatch(cleaned) ? book.title : cleaned;
}

// MARK: series from title

/** A series and volume read from a title, for a book without a series; never for boxsets. */
export function seriesHint(book) {
  if (book.series || isExcludedCollectionTitle(book.title) || book.tags?.includes(BOXSET_TAG) || periodicalMatch(book.title, book.tags)) return null;
  const hint = parseSeriesVolume(book.title);
  if (!hint || !Number.isFinite(hint.index) || hint.index <= 0) return null;
  const name = hint.seriesName.trim();
  // A name with an unclosed bracket means the marker sat inside a parenthetical the parser cut.
  if (length(name) < 2 || /[（(【[]/u.test(name) && !/[）)】\]]/u.test(name)) return null;
  return { ...hint, seriesName: name };
}

// MARK: score

function score(book, categories, duplicate) {
  const has = (...ids) => ids.some(id => categories.has(id));
  const titlePoints = book.title.trim() ? 10 : 0;
  const authorPoints = book.authors.some(author => author.trim()) ? 10 : 0;
  const identity = has('spamEmail', 'spamPromo', 'spamName') ? Math.min(titlePoints + authorPoints, 5) : titlePoints + authorPoints;
  const isbn = !book.isbn ? 0 : has('invalidISBN') ? 3 : 15;
  const plain = (book.comments ?? '').replace(/<[^>]+>/gu, ' ').trim();
  const descriptionLength = length(plain);
  const description = descriptionLength >= 50 ? 15 : descriptionLength >= 1 ? 8 : 0;
  const tags = book.tags.length === 0 ? 0 : has('tagSpam', 'sourceSiteTag') ? 3 : 10;
  // Swift trims `.whitespaces` here (newlines kept), unlike the publisher checks.
  const publisherPresent = (book.publisher ?? '').replace(/^[\p{Zs}\t]+|[\p{Zs}\t]+$/gu, '') !== '';
  const publication = (publisherPresent && !has('badPublisher', 'urlPublisher') ? 5 : 0) +
    (book.pubdate && !has('invalidYear') ? 5 : 0);
  const points = {
    identity, isbn, cover: book.hasCover ? 10 : 0, description, tags, publication,
    // Like the Swift default (`.clear`), a book without duplicate evidence keeps the full 10 points.
    duplicate: duplicate?.state === 'duplicate' ? 0 : duplicate?.state === 'possible' ? 5 : 10,
    language: book.languages.length && !has('nonChinese', 'japanese') ? 5 : 0,
    formats: book.formats.length ? 5 : 0,
  };
  const total = Object.values(points).reduce((sum, value) => sum + value, 0);
  return { total, points };
}

function grade(total) {
  const [, id, label] = GRADES.find(([upper]) => total <= upper) ?? GRADES.at(-1);
  return { id, label };
}

// MARK: duplicates

/**
 * Group likely duplicates with CalibreMate's keys: the same valid ISBN
 * (ISBN-10 folded to 13) is a duplicate, the same normalized title and first
 * author is a possible duplicate. Boxsets and special editions stay out, and
 * groups that are volumes of one series (SeriesVolumeDetector) or titles with
 * conflicting subtitles are kept apart. CalibreMate's scoring of formats and
 * sizes is not ported.
 */
export function findDuplicates(books) {
  const byIsbn = new Map(), byTitle = new Map();
  const add = (map, key, book) => map.set(key, [...(map.get(key) ?? []), book]);
  for (const book of books) {
    if (isExcludedCollectionTitle(book.title) || book.tags?.includes(BOXSET_TAG)) continue;
    const isbn = normalizedIsbnKey(book.isbn);
    if (isbn) add(byIsbn, isbn, book);
    const key = titleAuthorKey(cleanTitle(book.title, book.authors), book.authors);
    if (key) add(byTitle, key, book);
  }
  const volumes = (members) => analyzeSeriesVolumes(members.map(b => ({ title: b.title, authors: b.authors, isbn: b.isbn }))).kind === 'seriesVolumes';
  const evidence = new Map();
  const groups = [];
  for (const [key, members] of byIsbn) {
    if (members.length < 2) continue;
    if (volumes(members)) { groups.push({ kind: 'series', key, ids: members.map(b => b.id) }); continue; }
    groups.push({ kind: 'isbn', key, ids: members.map(b => b.id) });
    for (const b of members) evidence.set(b.id, { state: 'duplicate', groupId: 'isbn:' + key, groupSize: members.length, confidence: 0.95 });
  }
  for (const [key, members] of byTitle) {
    if (members.length < 2) continue;
    if (volumes(members) || hasConflictingStructuredTitles(members.map(b => b.title))) continue;
    groups.push({ kind: 'title', key, ids: members.map(b => b.id) });
    for (const b of members) {
      if (!evidence.has(b.id)) evidence.set(b.id, { state: 'possible', groupId: 'title:' + key, groupSize: members.length, confidence: 0.6 });
    }
  }
  return { evidence, groups: groups.filter(g => g.kind !== 'series'), seriesGroups: groups.filter(g => g.kind === 'series') };
}

// MARK: default rule set (CalibreMate defaults)

const DEFAULT_RULES = createRules();

/** Evaluates one normalized book with the default rules. */
export function evaluateBook(book, now = new Date()) {
  return DEFAULT_RULES.evaluate(book, { now });
}

/** Proposed fix-level values with the default rules, or null. */
export function suggestedFix(book) {
  return DEFAULT_RULES.suggestedFix(book);
}

/** Description of the default rules. */
export function ruleCatalog() {
  return DEFAULT_RULES.catalog();
}

export { DIMENSIONS };
