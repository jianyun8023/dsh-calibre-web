const splitList = (text) => [...new Set(text.split(/[,，\n]/).map(s => s.trim()).filter(Boolean))];

const LANGUAGE_CODES = { zho: 'zh', chi: 'zh', eng: 'en', jpn: 'ja', kor: 'ko', fra: 'fr', fre: 'fr', deu: 'de', ger: 'de',
  rus: 'ru', spa: 'es', ita: 'it', por: 'pt', ara: 'ar', nld: 'nl', dut: 'nl', swe: 'sv', pol: 'pl', tur: 'tr', vie: 'vi', tha: 'th' };
let languageNames = null;
try { languageNames = new Intl.DisplayNames(['zh-CN'], { type: 'language' }); } catch { /* old engines */ }
const languageName = (code) => {
  const short = LANGUAGE_CODES[code] ?? (code.length === 2 ? code : null);
  try { return short && languageNames ? languageNames.of(short) : code; } catch { return code; }
};
const quoteSearch = (value) => '"=' + String(value).replace(/["\\]/g, '\\$&') + '"';
const realDate = (iso) => { const d = iso ? new Date(iso) : null; return d && !Number.isNaN(d.getTime()) && d.getFullYear() >= 1000 ? d : null; };
const formatDate = (iso) => realDate(iso)?.toLocaleDateString('zh-CN') ?? '';
// Calibre stores publication dates mid-month and shows them as month and year.
const formatMonth = (iso) => { const d = realDate(iso); return d ? `${d.getFullYear()}年${d.getMonth() + 1}月` : ''; };
const formatSize = (bytes) => !bytes ? '' : bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
const stars = (rating) => { const n = Math.round(Number(rating) || 0); return n > 0 ? '★'.repeat(Math.min(5, n)) + '☆'.repeat(Math.max(0, 5 - n)) : ''; };

/** Category item to the Calibre search that lists its books. */
function categoryQuery(field, name) {
  if (field === 'rating') {
    const n = (name.match(/★/g) ?? []).length + (name.includes('½') ? 0.5 : 0);
    return n ? `rating:${n}` : null;
  }
  if (field === 'search') return `search:${quoteSearch(name)}`;
  return `${field}:${quoteSearch(name)}`;
}

export { splitList, formatSize, quoteSearch, stars, languageName, categoryQuery, realDate, formatDate, formatMonth };
