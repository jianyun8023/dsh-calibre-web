import { CalibreError } from '../domain/calibre-error.mjs';
import { bookCard } from './book-card.mjs';
import { PAGE_SIZES, VERDICT_FILTERS } from './library-view.mjs';

const SUGGEST_FIELDS = [['authors', '作者'], ['tags', '标签'], ['series', '丛书'], ['publisher', '出版方']];
const NAMES_MS = 10 * 60 * 1000;
const RELATED = 12;
const quote = (value) => '"=' + String(value).replace(/["\\]/g, '\\$&') + '"';

/**
 * The books the detail page lists under a book: others in its series, by
 * series index, and other books by its first author, newest first.
 */
async function relatedBooks(runtime, library, book, rules, signal) {
  const client = runtime.client();
  const searches = [];
  if (book.series) searches.push(['series', client.search(library, { query: `series:${quote(book.series)}`, num: RELATED + 1, sort: 'series_index', sortOrder: 'asc', signal })]);
  if (book.authors?.[0]) searches.push(['author', client.search(library, { query: `authors:${quote(book.authors[0])}`, num: RELATED + 1, sort: 'pubdate', sortOrder: 'desc', signal })]);
  const found = await Promise.all(searches.map(([, p]) => p.catch(() => ({ ids: [] }))));
  const want = [...new Set(found.flatMap(f => f.ids).filter(id => id !== book.id))];
  const raw = want.length ? await client.books(library, want, signal) : {};
  const cards = (list) => list.filter(id => id !== book.id && raw?.[String(id)]).slice(0, RELATED).map(id => bookCard(id, raw[String(id)], rules));
  return Object.fromEntries(searches.map(([kind], i) => [kind, cards(found[i].ids)]));
}

// One instance per Host, shared by HTTP and tools. Only the view owns navigation.
export function createLibraryQueries(runtime, view) {
  const names = new Map();   // `${library}:${field}` -> { at, list: Promise<string[]> }

  async function fieldNames(library, field, signal) {
    const key = `${library}:${field}`;
    const hit = names.get(key);
    if (hit && Date.now() - hit.at < NAMES_MS) return hit.list;
    const list = runtime.client().fieldNames(library, field, signal);
    names.set(key, { at: Date.now(), list });
    list.catch(() => { if (names.get(key)?.list === list) names.delete(key); });
    return list;
  }

  async function openBook({ libraryId, bookId }, signal, { rules = runtime.rules(), detail = false, customColumns } = {}) {
    const raw = (await runtime.client().books(libraryId, [bookId], signal))?.[String(bookId)];
    if (!raw) return { id: bookId, missing: true };
    const book = bookCard(bookId, raw, rules, { detail, customColumns });
    book.related = await relatedBooks(runtime, libraryId, book, rules, signal);
    return book;
  }

  /** The current page for the library panel, in one response. */
  async function pageData(signal) {
    const rules = runtime.rules();
    const current = view.view();
    const [meta, { total, ids: pageIds, raw, filterInfo }] = await Promise.all([view.meta(current.libraryId, signal), view.page(signal)]);
    const books = pageIds.map(id => raw?.[String(id)] ? bookCard(id, raw[String(id)], rules) : { id, missing: true });
    const counts = { delete: 0, fix: 0, review: 0, ok: 0 };
    for (const book of books) if (book.verdict) counts[book.verdict]++;
    const detail = current.bookId ? await openBook(current, signal, { rules, detail: true, customColumns: meta.customColumns }) : null;
    return {
      status: 'ok', view: current, total, ruleVersion: rules.version, counts, books, detail, filterInfo,
      fixable: books.filter(book => book.proposedFix).length,
      calibreUrl: runtime.client().base.href,
      allowWrites: runtime.allowWrites(), allowDeletes: runtime.allowDeletes(),
      sorts: meta.sorts, virtualLibraries: meta.virtualLibraries, categories: meta.categories,
      customColumns: meta.customColumns, pageSizes: PAGE_SIZES, filters: VERDICT_FILTERS,
    };
  }

  async function getBook(id, signal) {
    if (!Number.isSafeInteger(id) || id <= 0) return { status: 'invalid_book' };
    const libraryId = view.view().libraryId;
    const raw = (await runtime.client().books(libraryId, [id], signal))?.[String(id)];
    if (!raw) return { status: 'book_not_found', id };
    const rules = runtime.rules();
    const { customColumns } = await view.meta(libraryId, signal);
    return { status: 'ok', libraryId, ruleVersion: rules.version, book: bookCard(id, raw, rules, { detail: true, customColumns }) };
  }

  async function search(options, signal) {
    const libraryId = view.view().libraryId;
    const num = Math.min(Math.max(options.num ?? 20, 1), 100);
    const offset = Math.min(Math.max(options.offset ?? 0, 0), 1_000_000);
    const [field, order = 'desc'] = String(options.sort || 'timestamp.desc').split('.');
    const { sorts, virtualLibraries } = await view.meta(libraryId, signal);
    if (!sorts.some(o => o.field === field) || !['asc', 'desc'].includes(order)) return { status: 'unsupported_sort', sorts: sorts.map(o => o.field) };
    if (options.vl && !virtualLibraries.includes(options.vl)) return { status: 'unknown_virtual_library', virtualLibraries };
    let found;
    try {
      found = await runtime.client().search(libraryId, { query: options.query ?? '', offset, num, sort: field, sortOrder: order, vl: options.vl ?? '', signal });
    } catch (error) {
      if (error instanceof CalibreError && error.status === 500) return { status: 'invalid_query', query: options.query };
      throw error;
    }
    const rules = runtime.rules();
    const raw = found.ids.length ? await runtime.client().books(libraryId, found.ids, signal) : {};
    const books = found.ids.map(id => {
      const book = raw?.[String(id)] ? bookCard(id, raw[String(id)], rules) : null;
      return book ? { id, title: book.title, authors: book.authors, ...(book.series ? { series: book.series, seriesIndex: book.seriesIndex } : {}),
        ...(book.year ? { year: book.year } : {}), ...(book.publisher ? { publisher: book.publisher } : {}), verdict: book.verdict, score: book.score } : { id, missing: true };
    });
    return {
      status: 'ok', libraryId, query: options.query ?? '', ...(options.vl ? { virtualLibrary: options.vl } : {}), sort: `${field}.${order}`, total: found.total, offset, books,
      ...(offset + books.length < found.total ? { nextOffset: offset + books.length } : {}),
    };
  }

  async function categoryPage(key, { offset, num, sort }, signal) {
    const library = view.view().libraryId;
    const { categories } = await view.meta(library, signal);
    const category = categories.find(c => c.key === key);
    if (!category) return null;
    const page = await runtime.client().category(library, key, { offset, num, sort, sortOrder: sort === 'name' ? 'asc' : 'desc', signal });
    return { key, field: category.field, name: category.name, offset, total: page.total,
      items: page.items.map(i => ({ ...i, name: i.name.slice(0, 300) })) };
  }

  async function suggest(text, signal) {
    const library = view.view().libraryId;
    const groups = await Promise.all(SUGGEST_FIELDS.map(async ([field, label]) => {
      const list = await fieldNames(library, field, signal).catch(() => []);
      const starts = [], contains = [];
      for (const name of list) {
        const lower = name.toLowerCase();
        if (lower.startsWith(text)) starts.push(name); else if (lower.includes(text)) contains.push(name);
        if (starts.length >= 6) break;
      }
      return { field, label, items: [...starts, ...contains].slice(0, 6).map(n => n.slice(0, 200)) };
    }));
    return { groups: groups.filter(g => g.items.length) };
  }

  async function books(library, wanted, signal) {
    const raw = await runtime.client().books(library, wanted, signal);
    const rules = runtime.rules();
    return { libraryId: library, ruleVersion: rules.version,
      books: wanted.map(id => raw?.[String(id)] ? bookCard(id, raw[String(id)], rules) : { id, missing: true }) };
  }

  return { pageData, getBook, openBook, books, search, categoryPage, suggest };
}
