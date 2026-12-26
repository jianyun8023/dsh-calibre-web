// Title rules for duplicate and boxset governance, ported from CalibreMate
// (calibre-app):
//   Sources/CalibreMateDomain/SeriesVolumeParser.swift
//   Sources/GovernanceCore/Boxset/BoxsetKeywords.swift, the keyword parts of
//     BoxsetDetector.swift and BoxsetSpineEvidence.isReliable
//   Sources/GovernanceCore/Duplicate/DuplicateFingerprint.swift
//   Sources/GovernanceCore/Duplicate/SeriesVolumeDetector.swift
// Keep the rules aligned with the Swift source so both tools agree on groups.
//
// Regex translation (NSRegularExpression/ICU -> JS `u` flag):
// - ICU `\s` is the Unicode White_Space property, hence `\p{White_Space}`.
// - ICU `\p{Han}` is `\p{Script=Han}`.
// - Inline `(?i:...)` is expanded per letter; Node 22 lacks regexp modifiers.
// Swift counts Characters (grapheme clusters) and compares Strings by
// canonical equivalence, so counts use `Intl.Segmenter` and match keys are NFC.

const segmenter = new Intl.Segmenter();
const graphemes = (s) => Array.from(segmenter.segment(s), part => part.segment);
const str = (value) => (typeof value === 'string' ? value : value == null ? '' : String(value));

const icu = (source) => source.replaceAll('\\s', '\\p{White_Space}').replaceAll('\\p{Han}', '\\p{Script=Han}');
const icuRegex = (source, flags = '') => new RegExp(icu(source), `u${flags}`);

// `(?i:...)` replacement. ICU and JS `iu` also fold K (Kelvin) and long s.
const EXTRA_FOLDS = { k: '\u212A', s: '\u017F' };
const caseless = (source) => source.replace(/\\.|[a-z]/gi, (token) => (token.length > 1 ? token
  : `[${token.toLowerCase()}${token.toUpperCase()}${EXTRA_FOLDS[token.toLowerCase()] ?? ''}]`));

// Foundation CharacterSet.whitespacesAndNewlines and .whitespaces.
const WHITESPACE_NEWLINE = '\\p{Z}\\t\\n\\v\\f\\r\\u0085';
const WHITESPACE = '\\p{Zs}\\t';
const trimmer = (set) => {
  const regex = new RegExp(`^[${set}]+|[${set}]+$`, 'gu');
  return (s) => s.replace(regex, '');
};
const trimWhitespaceNewlines = trimmer(WHITESPACE_NEWLINE);
const trimWhitespace = trimmer(WHITESPACE);
const trimBaseSet = trimmer('：:·•—–\\-_~、，,。.　 ()（）\\[\\]【】《》' + WHITESPACE_NEWLINE);

// CharacterSet.alphanumerics (L*, M*, N*) plus the Swift `isCJK` ranges.
const NON_KEY_CHARS = /[^\p{L}\p{M}\p{N}\u3400-\u4DBF\u4E00-\u9FFF]/gu;
const KEY_CHAR = /[\p{L}\p{M}\p{N}\u3400-\u4DBF\u4E00-\u9FFF]/u;
const keyChars = (s) => s.replace(NON_KEY_CHARS, '').normalize('NFC');

// MARK: - SeriesVolumeParser

const CHINESE_DIGITS = new Map([
  ['零', 0], ['〇', 0], ['一', 1], ['二', 2], ['两', 2], ['三', 3], ['四', 4],
  ['五', 5], ['六', 6], ['七', 7], ['八', 8], ['九', 9],
]);
const ROMAN_VALUES = new Map([['I', 1], ['V', 5], ['X', 10], ['L', 50], ['C', 100], ['D', 500], ['M', 1000]]);
const ROMAN_UNICODE = new Map([
  ['Ⅰ', 'I'], ['Ⅱ', 'II'], ['Ⅲ', 'III'], ['Ⅳ', 'IV'], ['Ⅴ', 'V'], ['Ⅵ', 'VI'],
  ['Ⅶ', 'VII'], ['Ⅷ', 'VIII'], ['Ⅸ', 'IX'], ['Ⅹ', 'X'], ['Ⅺ', 'XI'], ['Ⅻ', 'XII'],
  ['Ⅼ', 'L'], ['Ⅽ', 'C'], ['Ⅾ', 'D'], ['Ⅿ', 'M'],
  ['ⅰ', 'I'], ['ⅱ', 'II'], ['ⅲ', 'III'], ['ⅳ', 'IV'], ['ⅴ', 'V'], ['ⅵ', 'VI'],
  ['ⅶ', 'VII'], ['ⅷ', 'VIII'], ['ⅸ', 'IX'], ['ⅹ', 'X'], ['ⅺ', 'XI'], ['ⅻ', 'XII'],
  ['ⅼ', 'L'], ['ⅽ', 'C'], ['ⅾ', 'D'], ['ⅿ', 'M'],
]);
const INT_MAX = 9223372036854775807n;
const INT_MIN = -9223372036854775808n;

const rule = (source, confidence, resolve, flags = '') => ({ regex: icuRegex(source, flags), confidence, resolve });
const ROMAN = '[ivxlcdmⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩⅪⅫⅬⅭⅮⅯⅰⅱⅲⅳⅴⅵⅶⅷⅸⅹⅺⅻⅼⅽⅾⅿ]';

const HINT_RULES = [
  // （上卷）/【中册】/(下): bracket-wrapped 上中下 with an optional unit.
  rule(String.raw`[（(\[【]\s*([上中下])(?:卷|册|冊|部|集|篇|辑|輯)?\s*[)）\]】]`, 'high', sequentialChar),
  // 上卷 / 中册 / 下部.
  rule('([上中下])(?:卷|册|冊|部|集|篇|辑|輯)', 'high', sequentialChar),
  // 第3卷 / 第三册 / 第N季 / 第四辑.
  rule(String.raw`第\s*([0-9０-９一二三四五六七八九十两〇零百]+)\s*(?:卷|册|冊|部(?!曲)|集|篇|季|辑|輯)`, 'high', parseNumber),
  // 卷一 / 册2 / 辑3.
  rule(String.raw`(?:卷|册|冊|部(?!曲)|集|篇|辑|輯)\s*([0-9０-９一二三四五六七八九十两〇零]+)`, 'high', parseNumber),
  // 2卷 / 三册 / 四辑; 三部曲 is a collection phrase, not a volume.
  rule(String.raw`([0-9０-９一二三四五六七八九十两〇零]+)\s*(?:卷|册|冊|部(?!曲)|集|篇|辑|輯)`, 'high', parseNumber),
  // Vol. 2 / Volume 3 / Book 1 / Part 2.
  rule(String.raw`(?:vol\.?|volume|book|part|pt\.?)\s*([0-9]+)`, 'high', parseNumber, 'i'),
  // Terminal Roman numeral token: "我爱问连岳 IV".
  rule(String.raw`(?:^|[\s　\-_—–:：])(${ROMAN}{1,8})\s*$`, 'high', romanNumber, 'i'),
  // Roman numeral joined to a CJK title: "我爱问连岳Ⅰ" (not "ASCII").
  rule(String.raw`(?<=\p{Han})(${ROMAN}{1,8})\s*$`, 'high', romanNumber, 'i'),
  // （一）/（2）: bracketed bare numeral.
  rule(String.raw`[（(]\s*([一二三四五六七八九十]+|[0-9]{1,2})\s*[)）]`, 'medium', parseNumber),
];

const AMBIGUOUS_TERMINAL_RULES = [
  // "江宁织造 上" / "江宁织造 下".
  rule(String.raw`[\s　]+([上中下])\s*$`, 'low', sequentialChar),
  // One bare terminal Chinese digit: "射鵰英雄傳一".
  rule(String.raw`(?<=\p{Han})(?<![一二三四五六七八九十两〇零])([一二三四五六七八九])\s*$`, 'low', parseNumber),
];

function matchRules(value, rules) {
  if (value === '') return null;
  for (const { regex, resolve, confidence } of rules) {
    const match = regex.exec(value);
    if (!match || match[1] === undefined) continue;
    const index = resolve(match[1]);
    if (index === null) continue;
    const seriesName = trimBaseSet(value.slice(0, match.index));
    if (!seriesName) continue;
    return { seriesName, index, marker: match[0], confidence };
  }
  return null;
}

/**
 * Series volume hint from a title or other free text (Swift `hint(in:)`).
 * @returns {{ seriesName: string, index: number, marker: string, confidence: 'high'|'medium' } | null}
 */
export function parseSeriesVolume(text) {
  return matchRules(str(text), HINT_RULES);
}

/**
 * Low-confidence terminal hint (`江宁织造 上`, `射鵰英雄傳一`) for duplicate
 * groups only; siblings must confirm it. Null when `parseSeriesVolume` hits.
 */
export function ambiguousTerminalHint(text) {
  const value = str(text);
  if (parseSeriesVolume(value) !== null) return null;
  const candidate = matchRules(value, AMBIGUOUS_TERMINAL_RULES);
  if (!candidate) return null;
  const meaningful = Array.from(candidate.seriesName).filter(c => KEY_CHAR.test(c)).length;
  return meaningful >= 3 ? candidate : null;
}

/** Arabic, full-width or Chinese numeral to a positive integer, else null. */
export function parseNumber(raw) {
  const s = trimWhitespace(str(raw));
  if (!s) return null;
  const ascii = s.replace(/[０-９]/gu, d => String.fromCharCode(d.charCodeAt(0) - 0xFF10 + 0x30));
  // Swift `Int(String)`: optional sign, ASCII digits, 64-bit range.
  if (/^[+-]?[0-9]+$/.test(ascii)) {
    const n = BigInt(ascii);
    if (n >= INT_MIN && n <= INT_MAX) return n > 0n ? Number(n) : null;
  }
  const n = chineseNumber(s);
  return n !== null && n > 0 ? n : null;
}

function chineseNumber(s) {
  const chars = graphemes(s.normalize('NFC'));
  if (chars.length === 1 && chars[0] === '十') return 10;
  const ten = chars.indexOf('十');
  if (ten >= 0) {
    const tens = ten > 0 ? (CHINESE_DIGITS.get(chars[0]) ?? 0) : 1;
    const ones = ten + 1 < chars.length ? (CHINESE_DIGITS.get(chars[ten + 1]) ?? 0) : 0;
    return tens * 10 + ones;
  }
  return CHINESE_DIGITS.get(chars[0]) ?? null;
}

function sequentialChar(s) {
  return { 上: 1, 中: 2, 下: 3 }[s] ?? null;
}

function romanNumber(raw) {
  const numerals = graphemes(graphemes(raw).map(c => ROMAN_UNICODE.get(c) ?? c.toUpperCase()).join(''));
  if (!numerals.length || !numerals.every(c => ROMAN_VALUES.has(c))) return null;
  let total = 0;
  let previous = 0;
  for (const numeral of numerals.reverse()) {
    const value = ROMAN_VALUES.get(numeral);
    if (value < previous) {
      total -= value;
    } else {
      total += value;
      previous = value;
    }
  }
  return total > 0 ? total : null;
}

// MARK: - BoxsetKeywords

/**
 * Strong boxset markers (JS `u` source): the title declares a combined set.
 * 大全集 is excluded (single fat volume); 联合集团 is not 合集.
 */
export const STRONG_BOXSET_PATTERN = icu(String.raw`套装|套裝|典藏套装|超值套装|(?<!大)全集|(?<![联聯])合集`
  + String.raw`|[全共]\s*[0-9０-９一二三四五六七八九十]+\s*[册冊本卷部]`
  + String.raw`|[0-9０-９]+\s*[册冊本卷]套`
  + `|(?:${caseless(String.raw`boxed?\s*set|complete\s+(?:works|collection|series)`)})`);

/** Weak boxset markers (JS `u` source): need OCR or spine corroboration. */
export const WEAK_BOXSET_PATTERN = icu('典藏|珍藏|纪念版|作品集|文集|合辑|大全集|[三四五六]部曲'
  + `|(?:${caseless('trilogy|anthology|omnibus|collection')})`);

/** Special editions excluded from duplicate grouping (not boxsets). */
export const EDITION_EXCLUSION_PATTERN = '典藏版|纪念版';

/** Everything the duplicate scanner drops: strong sets, special editions, 大全集. */
export const DUPLICATE_EXCLUSION_PATTERN = `${STRONG_BOXSET_PATTERN}|${EDITION_EXCLUSION_PATTERN}|大全集`;

const strongAll = new RegExp(STRONG_BOXSET_PATTERN, 'gu');
const weakAll = new RegExp(WEAK_BOXSET_PATTERN, 'gu');
const editionRegex = new RegExp(EDITION_EXCLUSION_PATTERN, 'u');
const duplicateExclusionRegex = new RegExp(DUPLICATE_EXCLUSION_PATTERN, 'u');

const distinctHits = (regex, value) => [...new Set(Array.from(str(value).matchAll(regex), m => m[0]))];

/** Distinct strong-marker substrings in match order. */
export function strongBoxsetHits(text) {
  return distinctHits(strongAll, text);
}

/** Distinct weak-marker substrings in match order. */
export function weakBoxsetHits(title) {
  return distinctHits(weakAll, title);
}

/** True when a title is a declared set or special edition (duplicate exclusion). */
export function isCollectionOrSpecialEdition(title) {
  return duplicateExclusionRegex.test(str(title));
}

/** UTF-16 `{ start, end }` of the first duplicate-exclusion marker, or null. */
export function firstDuplicateExclusionRange(title) {
  const match = duplicateExclusionRegex.exec(str(title));
  return match ? { start: match.index, end: match.index + match[0].length } : null;
}

/**
 * Keyword summary of one title. `marker` is the first strong hit, else the
 * first weak hit, else the special-edition marker.
 */
export function boxsetMatch(title) {
  const value = str(title);
  const strongHits = strongBoxsetHits(value);
  const weakHits = weakBoxsetHits(value);
  const edition = editionRegex.exec(value)?.[0] ?? null;
  return {
    strong: strongHits.length > 0,
    weak: weakHits.length > 0,
    specialEdition: edition !== null,
    excludedFromDuplicates: isCollectionOrSpecialEdition(value),
    marker: strongHits[0] ?? weakHits[0] ?? edition,
    strongHits,
    weakHits,
  };
}

// MARK: - BoxsetDetector (keyword parts)

/** Swift `BoxsetSpineEvidence.isReliable`. */
export function isReliableSpineEvidence(evidence) {
  if (!evidence) return false;
  const { bookCount, confidence } = evidence;
  const titles = Array.isArray(evidence.recognizedTitles) ? evidence.recognizedTitles.length : 0;
  return Number.isInteger(bookCount) && bookCount >= 2 && bookCount <= 200
    && Number.isFinite(confidence) && confidence >= 0 && confidence <= 1
    && titles <= bookCount && confidence >= 0.7;
}

/** First OCR line carrying a strong marker, trimmed; null otherwise. */
export function boxsetOcrSnippet(text) {
  if (typeof text !== 'string' || text === '') return null;
  // Swift splits on the "\n" Character; "\r\n" is one Character there.
  for (const line of text.split(/(?<!\r)\n/u)) {
    const candidate = trimWhitespace(line);
    if (strongBoxsetHits(candidate).length) return candidate;
  }
  return null;
}

/**
 * Swift `BoxsetDetector.classify`: strong title hit -> high; weak hit plus OCR
 * or reliable spines -> medium; OCR or spines alone -> low; else null.
 * @returns {{ confidence: 'high'|'medium'|'low', titleReasons: string[], ocrSnippet: string|null } | null}
 */
export function classifyBoxset(title, { ocrText = null, spineEvidence = null } = {}) {
  const strong = strongBoxsetHits(title);
  const ocrSnippet = boxsetOcrSnippet(ocrText);
  const reliableSpines = isReliableSpineEvidence(spineEvidence);
  if (strong.length) return { confidence: 'high', titleReasons: strong, ocrSnippet };
  const weak = weakBoxsetHits(title);
  if (weak.length && (ocrSnippet !== null || reliableSpines)) return { confidence: 'medium', titleReasons: weak, ocrSnippet };
  if (ocrSnippet !== null) return { confidence: 'low', titleReasons: [], ocrSnippet };
  if (reliableSpines) return { confidence: 'low', titleReasons: [], ocrSnippet: null };
  return null;
}

/** True when OCR could still change the verdict (no strong title hit). */
export function needsBoxsetOcr(title) {
  return strongBoxsetHits(title).length === 0;
}

/** True when the title carries a weak marker. */
export function hasWeakBoxsetHit(title) {
  return weakBoxsetHits(title).length > 0;
}

// MARK: - DuplicateFingerprint

// Character.isNumber checks the first scalar; values here cover Nd digits only.
const NUMBER_CHAR = /^\p{N}/u;
const DECIMAL_DIGIT = /^\p{Nd}$/u;

function wholeNumberValue(ch) {
  if (!DECIMAL_DIGIT.test(ch)) return null;
  // Unicode encodes every decimal digit set as a contiguous 0...9 run.
  const cp = ch.codePointAt(0);
  let offset = 0;
  while (DECIMAL_DIGIT.test(String.fromCodePoint(cp - offset - 1))) offset += 1;
  return offset % 10;
}

const weightedSum = (digits) => digits.reduce((sum, d, i) => sum + d * (i % 2 === 0 ? 1 : 3), 0);

function isValidISBN10(chars) {
  if (chars.length !== 10) return false;
  let sum = 0;
  for (const [offset, c] of chars.entries()) {
    const digit = offset === 9 && c === 'X' ? 10 : wholeNumberValue(c);
    if (digit === null) return false;
    sum += (10 - offset) * digit;
  }
  return sum % 11 === 0;
}

function isValidISBN13(chars) {
  const digits = chars.map(wholeNumberValue).filter(d => d !== null);
  return digits.length === 13 && weightedSum(digits) % 10 === 0;
}

/** Canonical ISBN-13 key (ISBN-10 converted to 978), or null when invalid. */
export function isbnKey(isbn) {
  if (isbn == null) return null;
  const cleaned = graphemes(str(isbn))
    .filter(c => NUMBER_CHAR.test(c) || c === 'X' || c === 'x')
    .map(c => c.toUpperCase());
  if (cleaned.length === 10) {
    if (!isValidISBN10(cleaned)) return null;
    const prefix = '978' + cleaned.slice(0, 9).join('');
    const digits = graphemes(prefix).map(wholeNumberValue).filter(d => d !== null);
    return prefix + String((10 - weightedSum(digits) % 10) % 10);
  }
  if (cleaned.length === 13) {
    return cleaned.every(c => NUMBER_CHAR.test(c)) && isValidISBN13(cleaned) ? cleaned.join('') : null;
  }
  return null;
}

const AMAZON_ALIASES = new Set(['asin', 'mobi-asin', 'amazon_cn']);
const entriesOf = (identifiers) => (identifiers instanceof Map ? [...identifiers]
  : identifiers && typeof identifiers === 'object' ? Object.entries(identifiers) : []);

/** Set of standard `B…` ASINs from Calibre's asin / mobi-asin / amazon_cn aliases. */
export function amazonProductKeys(identifiers) {
  const keys = new Set();
  for (const [key, value] of entriesOf(identifiers)) {
    if (!AMAZON_ALIASES.has(trimWhitespaceNewlines(str(key)).toLowerCase())) continue;
    const normalized = trimWhitespaceNewlines(str(value)).toUpperCase();
    if (/^B[A-Z0-9]{9}$/.test(normalized)) keys.add(normalized);
  }
  return keys;
}

/** The single ASIN of one book, or null when absent or ambiguous. */
export function amazonProductKey(identifiers) {
  const keys = amazonProductKeys(identifiers);
  return keys.size === 1 ? [...keys][0] : null;
}

/** True when two books carry disjoint Amazon identity sets. */
export function hasDistinctAmazonProductIdentifiers(identifiersByBook) {
  const keysByBook = (identifiersByBook ?? []).map(amazonProductKeys).filter(keys => keys.size > 0);
  for (let i = 0; i < keysByBook.length; i++) {
    for (let j = i + 1; j < keysByBook.length; j++) {
      if (![...keysByBook[i]].some(key => keysByBook[j].has(key))) return true;
    }
  }
  return false;
}

// Only known edition/volume qualifiers are dropped from brackets; other
// bracketed subtitles (实践篇 / 理论篇) can identify separate works.
const BRACKETED = /[(（\[【]([^)）\]】]*)[)）\]】]/gu;
const IGNORABLE_QUALIFIERS = [
  icuRegex('^(?:精装|平装|完整版?|修订版|修正版|增订版|新版|典藏版|纪念版)$', 'i'),
  icuRegex(String.raw`^第?\s*[0-9０-９一二三四五六七八九十两〇零百]+\s*(?:版|卷|册|冊|部|集|篇|季|辑|輯)$`),
  icuRegex(String.raw`^(?:卷|册|冊|部|集|篇|辑|輯)\s*[0-9０-９一二三四五六七八九十两〇零百]+$`),
  icuRegex('^[上中下](?:卷|册|冊|部|集|篇|辑|輯)?$'),
  icuRegex('^(?:[0-9０-９]{1,2}|[一二三四五六七八九十]+)$'),
  icuRegex(String.raw`^(?:vol\.?|volume|book|part|pt\.?)\s*[0-9]+$`, 'i'),
];

function removeIgnorableBracketQualifiers(title) {
  let result = title;
  for (const match of Array.from(title.matchAll(BRACKETED)).reverse()) {
    const content = trimWhitespaceNewlines(match[1]);
    if (!IGNORABLE_QUALIFIERS.some(regex => regex.test(content))) continue;
    result = result.slice(0, match.index) + result.slice(match.index + match[0].length);
  }
  return result;
}

/**
 * Lowercased title without known edition/volume bracket qualifiers,
 * punctuation or whitespace: `活着(精装)` and `活着` collide.
 */
export function normalizedTitle(title) {
  return keyChars(removeIgnorableBracketQualifiers(str(title).toLowerCase()));
}

/** Normalized first-author key ('' when there is no author). */
export function authorKey(authors) {
  const first = Array.isArray(authors) ? authors[0] : undefined;
  return first == null ? '' : keyChars(str(first).toLowerCase());
}

/** `normalizedTitle|authorKey`, or null when the title normalizes to ''. */
export function titleAuthorKey(title, authors) {
  const key = normalizedTitle(title);
  return key ? `${key}|${authorKey(authors)}` : null;
}

const STRUCTURE_SEPARATORS = new Set([':', '：', '-', '－', '—', '–']);

/** Normalized `{ base, subtitle }` split at the first colon or dash, or null. */
export function structuredTitleParts(title) {
  const chars = graphemes(str(title));
  const at = chars.findIndex(c => STRUCTURE_SEPARATORS.has(c));
  if (at < 0) return null;
  const base = normalizedTitle(chars.slice(0, at).join(''));
  const subtitle = normalizedTitle(chars.slice(at + 1).join(''));
  return base && subtitle ? { base, subtitle } : null;
}

/**
 * True when title structure proves different works: one title is only the
 * subtitle of another (`苹果三剑客：史蒂夫·乔布斯传` vs `史蒂夫·乔布斯传`), or two
 * titles share a base with different subtitles.
 */
export function hasConflictingStructuredTitles(titles) {
  if (!Array.isArray(titles) || titles.length < 2) return false;
  const normalized = titles.map(title => normalizedTitle(title));
  const parts = titles.map(title => structuredTitleParts(title));
  for (let i = 0; i < titles.length; i++) {
    for (let j = i + 1; j < titles.length; j++) {
      const lhs = parts[i];
      const rhs = parts[j];
      if (lhs && normalized[j] === lhs.subtitle && normalized[i] !== normalized[j]) return true;
      if (rhs && normalized[i] === rhs.subtitle && normalized[i] !== normalized[j]) return true;
      if (lhs && rhs && lhs.base === rhs.base && lhs.subtitle !== rhs.subtitle) return true;
    }
  }
  return false;
}

function levenshtein(lhs, rhs) {
  let previous = Array.from({ length: rhs.length + 1 }, (_, i) => i);
  let current = new Array(rhs.length + 1).fill(0);
  for (let i = 1; i <= lhs.length; i++) {
    current[0] = i;
    for (let j = 1; j <= rhs.length; j++) {
      const cost = lhs[i - 1] === rhs[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    [previous, current] = [current, previous];
  }
  return previous[rhs.length];
}

/** Levenshtein similarity in 0...1 over grapheme clusters. */
export function similarity(a, b) {
  const left = str(a).normalize('NFC');
  const right = str(b).normalize('NFC');
  if (left === right) return 1;
  const lhs = graphemes(left);
  const rhs = graphemes(right);
  if (!lhs.length || !rhs.length) return 0;
  return 1 - levenshtein(lhs, rhs) / Math.max(lhs.length, rhs.length);
}

/** Lowest pairwise lowercased-title similarity as a 0-100 integer. */
export function groupSimilarityPercent(titles) {
  if (!Array.isArray(titles) || titles.length < 2) return 100;
  let minRatio = 1;
  for (let i = 0; i < titles.length; i++) {
    for (let j = i + 1; j < titles.length; j++) {
      minRatio = Math.min(minRatio, similarity(str(titles[i]).toLowerCase(), str(titles[j]).toLowerCase()));
    }
  }
  return Math.round(minRatio * 100);
}

// MARK: - SeriesVolumeDetector

/** Trims the separators, brackets and whitespace around a base title. */
export function trimBase(text) {
  return trimBaseSet(str(text));
}

/** Swift `isExcludedCollectionTitle`: boxset or special edition. */
export function isExcludedCollectionTitle(title) {
  return isCollectionOrSpecialEdition(title);
}

function removeBoxsetPhrase(title) {
  const range = firstDuplicateExclusionRange(title);
  return range ? title.slice(0, range.start) + title.slice(range.end) : title;
}

const COMPLEMENTARY_SEPARATORS = new Set(['：', ':', '－', '-', '—', '–']);
const POSITION_CHARS = new Set(['上', '中', '下']);

function complementaryPart(title) {
  let separator = -1;
  for (let i = title.length - 1; i >= 0; i--) {
    if (COMPLEMENTARY_SEPARATORS.has(title[i])) {
      separator = i;
      break;
    }
  }
  if (separator < 0) return null;
  const rawPart = trimWhitespaceNewlines(title.slice(separator + 1));
  if (!rawPart.endsWith('篇')) return null;
  const baseTitle = trimBase(title.slice(0, separator));
  const baseKey = normalizedTitle(baseTitle);
  const partKey = normalizedTitle(rawPart);
  if (graphemes(baseKey).length < 3 || graphemes(partKey).length < 2) return null;
  return { baseKey, baseTitle, partKey };
}

/**
 * Volume/boxset marker of one title.
 * @returns {{ baseKey: string, baseTitle: string, volume: number|null, partKey: string|null,
 *   evidence: 'explicit'|'ambiguousChineseNumeral'|'ambiguousPosition'|'complementaryPart'|'none',
 *   isBoxset: boolean }}
 */
export function volumeMarker(title) {
  const value = str(title);
  const isBoxset = isCollectionOrSpecialEdition(value);
  const make = (baseTitle, volume, evidence) => ({
    baseKey: normalizedTitle(baseTitle), baseTitle, volume, partKey: null, evidence, isBoxset,
  });
  const hint = parseSeriesVolume(value);
  if (hint) return make(hint.seriesName, hint.index, 'explicit');
  const ambiguous = ambiguousTerminalHint(value);
  if (ambiguous) {
    const last = graphemes(trimWhitespaceNewlines(value)).at(-1);
    return make(ambiguous.seriesName, ambiguous.index,
      POSITION_CHARS.has(last) ? 'ambiguousPosition' : 'ambiguousChineseNumeral');
  }
  const part = complementaryPart(value);
  if (part) return { ...part, volume: null, evidence: 'complementaryPart', isBoxset };
  const stripped = isBoxset ? removeBoxsetPhrase(value) : value;
  return {
    baseKey: normalizedTitle(stripped), baseTitle: trimBase(stripped), volume: null, partKey: null,
    evidence: 'none', isBoxset,
  };
}

// Two or more distinct, non-containing thematic parts.
function hasComplementaryPartConsensus(partKeys) {
  const distinct = [...new Set(partKeys)];
  if (distinct.length < 2) return false;
  for (let i = 0; i < distinct.length; i++) {
    for (let j = i + 1; j < distinct.length; j++) {
      if (distinct[i].includes(distinct[j]) || distinct[j].includes(distinct[i])) return false;
    }
  }
  return true;
}

function hasSufficientEvidence(markers, isbns, distinctVolumes) {
  const ambiguous = markers.filter(m => m.evidence === 'ambiguousChineseNumeral' || m.evidence === 'ambiguousPosition');
  if (!ambiguous.length) return true;
  if (ambiguous.every(m => m.evidence === 'ambiguousPosition')) return true;
  // A bare Chinese numeral needs three distinct indices or a shared ISBN.
  if (distinctVolumes.size >= 3) return true;
  const ambiguousISBNs = markers.flatMap((m, i) => (m.evidence === 'ambiguousChineseNumeral' ? [isbns[i]] : []));
  const shared = ambiguousISBNs[0];
  if (shared == null || ambiguousISBNs.some(key => key !== shared)) return false;
  // The shared ISBN must also belong to another volume-bearing member.
  return markers.filter((m, i) => m.volume !== null && isbns[i] === shared).length >= 2;
}

function seriesNameFrom(markers) {
  const counts = new Map();
  for (const { baseTitle } of markers) {
    if (baseTitle) counts.set(baseTitle, (counts.get(baseTitle) ?? 0) + 1);
  }
  // Most frequent, then longest, then first seen.
  let best = null;
  let bestCount = 0;
  let bestLength = 0;
  for (const [name, count] of counts) {
    const size = graphemes(name).length;
    if (count > bestCount || (count === bestCount && size > bestLength)) {
      [best, bestCount, bestLength] = [name, count, size];
    }
  }
  return best;
}

const toBook = (item) => (typeof item === 'string' ? { title: item, authors: [] } : item ?? {});

/**
 * Swift `SeriesVolumeDetector.analyze`: a series when all members share one
 * first author (or one valid ISBN) and one base work, and carry two or more
 * distinct volumes or complementary parts. Items are titles or
 * `{ title, authors, isbn }`; bare titles get no authors, as in
 * `analyze(titles:)`. Boxsets are not excluded here.
 * @returns {{ kind: 'seriesVolumes'|'notSeries', seriesName: string|null, volumes: (number|null)[] }}
 */
export function analyzeSeriesVolumes(items) {
  const books = Array.from(items ?? [], toBook);
  const markers = books.map(book => volumeMarker(book.title));
  const volumes = markers.map(m => m.volume);
  const notSeries = { kind: 'notSeries', seriesName: null, volumes };
  if (books.length < 2) return notSeries;

  const authorKeys = new Set(books.map(book => authorKey(book.authors ?? [])));
  const isbns = books.map(book => isbnKey(book.isbn));
  const hasSharedValidISBN = isbns.every(key => key !== null) && new Set(isbns).size === 1;
  if (authorKeys.size !== 1 && !hasSharedValidISBN) return notSeries;

  const baseKeys = markers.map(m => m.baseKey);
  if (baseKeys.some(key => !key) || new Set(baseKeys).size !== 1) return notSeries;
  const series = () => ({ kind: 'seriesVolumes', seriesName: seriesNameFrom(markers), volumes });
  const partKeys = markers.map(m => m.partKey).filter(key => key !== null);
  if (partKeys.length === markers.length && hasComplementaryPartConsensus(partKeys)) return series();
  const distinctVolumes = new Set(volumes.filter(v => v !== null));
  if (distinctVolumes.size < 2 || !hasSufficientEvidence(markers, isbns, distinctVolumes)) return notSeries;
  return series();
}

/**
 * True when the two titles (or `{ title, authors, isbn }` books) are distinct
 * volumes or complementary parts of one series, so duplicate grouping should
 * keep both. Same as `analyzeSeriesVolumes([a, b]).kind === 'seriesVolumes'`.
 */
export function areDistinctVolumes(a, b) {
  return analyzeSeriesVolumes([a, b]).kind === 'seriesVolumes';
}

/**
 * Pre-grouping key for the numbered-volume pass: the marker-stripped base key,
 * or the full normalized title for complementary parts; null when empty.
 */
export function seriesGroupingKey(title) {
  const marker = volumeMarker(title);
  const key = marker.evidence === 'complementaryPart' ? normalizedTitle(title) : marker.baseKey;
  return key || null;
}

/** Pre-grouping key for complementary `…篇` parts, or null. */
export function complementaryGroupingKey(title) {
  const marker = volumeMarker(title);
  return marker.evidence === 'complementaryPart' && marker.baseKey ? marker.baseKey : null;
}

/** Normalized part name of a complementary `…篇` title, or null. */
export function complementaryPartKey(title) {
  const marker = volumeMarker(title);
  return marker.evidence === 'complementaryPart' ? marker.partKey : null;
}

// MARK: periodicals (plugin rule, not part of CalibreMate)

// Issue markers in a title: a dated issue (2019年03月号, 2019年第3期, 2016年1月上半月刊),
// a frequency word (月刊, 周刊, 合订本), a brand's special issue (〈环球科学〉时间专刊),
// or an English volume/issue marker. A 杂志社 author alone is not enough: magazines
// also publish books.
const PERIODICAL_TITLE = [
  /(?:19|20)\d{2}\s*年\s*(?:第\s*[0-9一二三四五六七八九十]{1,3}\s*期|(?:0?[1-9]|1[0-2])\s*月\s*(?:[上中下]\s*(?:半月|旬)?\s*)?(?:号|刊|期))/u,
  /(?:19|20)\d{2}\s*[.\-/]\s*(?:0?[1-9]|1[0-2])\s*(?:期|号|刊)/u,
  // A name before the frequency word (中国新闻周刊), and not a book about it (周刊编辑手记).
  /\p{Script=Han}{2,}(?:双月刊|半月刊|月刊|周刊|旬刊|季刊|年刊)(?!编辑|研究|史|学|概论|简史)/u,
  /合订本/u,
  /[《〈][^》〉]{1,24}[》〉][^（）()]{0,12}?(?:专刊|特刊|增刊|合刊)/u,
  /\b(?:Magazine|Weekly|Monthly|Quarterly)\b/u,
  /\bVol(?:ume)?\.?\s*\d+\s*,?\s*(?:No|Issue)\.?\s*\d+/iu,
  /[[【(（]\s*(?:19|20)\d{2}[.\-/](?:0?[1-9]|1[0-2])[.\-/](?:0?[1-9]|[12]\d|3[01])\s*[\]】)）]/u,
];
const PERIODICAL_TAGS = new Set(['期刊', '杂志', '期刊杂志', '杂志期刊', '报刊', 'magazine', 'magazines', 'periodical', 'periodicals']);

/**
 * Whether a book looks like an issue of a periodical, from its title or a
 * periodical tag; `{ marker, by }` or null.
 */
export function periodicalMatch(title, tags = []) {
  const text = String(title ?? '').normalize('NFKC');
  for (const pattern of PERIODICAL_TITLE) {
    const match = text.match(pattern);
    if (match) return { marker: match[0].trim(), by: 'title' };
  }
  const tag = (Array.isArray(tags) ? tags : []).find(t => PERIODICAL_TAGS.has(String(t).trim().toLowerCase()));
  return tag ? { marker: String(tag).trim(), by: 'tag' } : null;
}
