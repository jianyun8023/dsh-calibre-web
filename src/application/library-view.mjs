// The library view: which library, virtual library, search, sort, verdict
// filter and page the Calibre panel shows, the open book, and the books the
// user selected. The Host owns it, so every browser that opens DSH (Desktop,
// LAN, a mobile gateway) and the model's tools see one view.
import { LIBRARY } from '../shared/library.mjs';
import { CalibreError } from '../domain/calibre-error.mjs';
import { bookFromCalibre } from '../domain/quality.mjs';

export const DEFAULT_SORT = 'timestamp.desc';
export const PAGE_SIZES = [24, 48, 96];
export const VERDICT_FILTERS = ['', 'problem', 'delete', 'fix', 'review', 'ok'];
export const FILTER_SCAN_LIMIT = 5000;
export const ACTIONS = ['search', 'next', 'previous', 'page', 'sort', 'size', 'detail', 'list', 'back', 'library', 'vl', 'filter', 'select', 'refresh'];
export const MAX_SELECTED = 200;

const FALLBACK_SORTS = [['timestamp', '日期'], ['sort', '书名'], ['author_sort', '作者'], ['pubdate', '出版日期'], ['rating', '评分'], ['last_modified', '修改日期']];
const EDITABLE = new Set(['text', 'comments', 'int', 'float', 'bool', 'datetime', 'rating', 'enumeration']);
const OPEN_MS = 6000;
const CACHE_MS = 20000;
const META_MS = 5 * 60 * 1000;
const SCAN_MS = 5 * 60 * 1000;
const HISTORY = 50;
const decodeHex = (hex) => Buffer.from(hex, 'hex').toString('utf8');

const fail = (status, extra = {}) => ({ status, ...extra });
const idList = (value) => {
  const ids = String(value ?? '').split(',').filter(Boolean).map(Number);
  return ids.every(n => Number.isSafeInteger(n) && n > 0) ? ids : null;
};

export function createLibraryView(runtime, { now = () => Date.now() } = {}) {
  let state = { version: 1, libraryId: null, vl: '', query: '', sort: DEFAULT_SORT, offset: 0, num: 48, bookId: null, filter: '', selected: [] };
  const history = [];
  let seenAt = 0;
  let cache = null;
  let scan = null;
  const metas = new Map();

  const libraryId = () => state.libraryId || runtime.libraryId();

  function view() {
    return {
      version: state.version, libraryId: libraryId(), vl: state.vl, query: state.query, sort: state.sort,
      offset: state.offset, num: state.num, pageNumber: Math.floor(state.offset / state.num) + 1,
      bookId: state.bookId, filter: state.filter, selected: [...state.selected], panelOpen: now() - seenAt < OPEN_MS,
    };
  }

  function change(next, { remember = true } = {}) {
    if (remember) {
      const { version, selected, ...rest } = state;
      history.push(rest);
      if (history.length > HISTORY) history.shift();
    }
    state = { ...state, ...next, version: state.version + 1 };
    cache = null;
    return { status: 'ok', view: view() };
  }

  /** Field metadata, sorts, virtual libraries and categories of one library, cached. */
  async function meta(library = libraryId(), signal) {
    const hit = metas.get(library);
    if (hit && now() - hit.at < META_MS) return hit.value;
    const client = runtime.client();
    const [init, categories] = await Promise.all([client.interfaceInit(library, signal), client.categories(library, signal)]);
    const fm = init.fieldMetadata;
    const sorts = (init.sortable.length ? init.sortable : FALLBACK_SORTS)
      .filter(([field]) => typeof field === 'string' && /^#?[\w]{1,64}$/.test(field) && field !== 'cover')
      .map(([field, label]) => ({ field, label: String(label || field) }));
    const customColumns = Object.entries(fm).filter(([key, f]) => key.startsWith('#') && f?.is_custom).map(([key, f]) => ({
      key, name: String(f.name || key), datatype: f.datatype,
      multiple: Boolean(f.is_multiple && Object.keys(f.is_multiple).length),
      editable: EDITABLE.has(f.datatype),
      ...(f.datatype === 'enumeration' ? { enumValues: Array.isArray(f.display?.enum_values) ? f.display.enum_values.map(String) : [] } : {}),
    }));
    const value = {
      sorts,
      virtualLibraries: Object.keys(init.virtualLibraries).filter(name => name.length <= 200),
      categories: categories.filter(c => c.isCategory).map(c => ({ key: c.key, field: decodeHex(c.key), name: c.name })),
      customColumns,
    };
    metas.set(library, { at: now(), value });
    return value;
  }

  async function search(query, offset, num, sort, vl, signal) {
    const [field, order] = sort.split('.');
    try {
      return await runtime.client().search(libraryId(), { query, offset, num, sort: field, sortOrder: order, vl, signal });
    } catch (error) {
      // Calibre answers a malformed search expression with a server error.
      if (error instanceof CalibreError && error.status === 500) throw Object.assign(new Error('Invalid search'), { code: 'invalid_query' });
      throw error;
    }
  }

  /**
   * Verdicts of the books the view's search finds, for the verdict filter:
   * the first FILTER_SCAN_LIMIT books in the view's order, cached.
   */
  async function scanned(signal) {
    const rules = runtime.rules();
    const key = JSON.stringify([libraryId(), state.vl, state.query, state.sort, rules.version]);
    if (scan?.key === key && now() - scan.at < SCAN_MS) return scan;
    const found = await search(state.query, 0, FILTER_SCAN_LIMIT, state.sort, state.vl, signal);
    const verdicts = new Map();
    const batches = [];
    for (let i = 0; i < found.ids.length; i += 200) batches.push(found.ids.slice(i, i + 200));
    let next = 0;
    async function worker() {
      while (next < batches.length) {
        const batch = batches[next++];
        const raw = await runtime.client().books(libraryId(), batch, signal);
        for (const id of batch) {
          const record = raw?.[String(id)];
          if (record) verdicts.set(id, rules.evaluate(bookFromCalibre(id, record)).verdict);
        }
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    scan = { key, at: now(), order: found.ids.filter(id => verdicts.has(id)), verdicts, total: found.total, scanned: found.ids.length };
    return scan;
  }

  const matches = (filter, verdict) => filter === 'problem' ? verdict !== 'ok' : verdict === filter;

  /** The books of the current page, cached until the view or the rules change. */
  async function page(signal) {
    const rules = runtime.rules();
    const key = JSON.stringify([libraryId(), state.vl, state.query, state.sort, state.offset, state.num, state.filter, rules.version]);
    if (cache?.key === key && now() - cache.at < CACHE_MS) return cache.value;
    let total, ids, filterInfo = null;
    if (state.filter) {
      const s = await scanned(signal);
      const filtered = s.order.filter(id => matches(state.filter, s.verdicts.get(id)));
      total = filtered.length;
      ids = filtered.slice(state.offset, state.offset + state.num);
      filterInfo = { scanned: s.scanned, total: s.total, limited: s.scanned < s.total };
    } else {
      const found = await search(state.query, state.offset, state.num, state.sort, state.vl, signal);
      total = found.total;
      ids = found.ids;
    }
    const raw = ids.length ? await runtime.client().books(libraryId(), ids, signal) : {};
    const value = { total, ids, raw, filterInfo };
    cache = { key, at: now(), value };
    return value;
  }

  async function exists(library, id, signal) {
    const raw = await runtime.client().books(library, [id], signal);
    return Boolean(raw?.[String(id)]);
  }

  function select(value) {
    const text = String(value ?? '');
    if (text === 'clear') return change({ selected: [] }, { remember: false });
    const [op, list] = text.includes(':') ? [text.slice(0, text.indexOf(':')), text.slice(text.indexOf(':') + 1)] : ['set', text];
    const ids = idList(list);
    if (!ids || !['set', 'add', 'remove'].includes(op)) return fail('invalid_selection');
    let next = op === 'set' ? ids : op === 'add' ? [...state.selected, ...ids] : state.selected.filter(id => !ids.includes(id));
    next = [...new Set(next)];
    if (next.length > MAX_SELECTED) return fail('too_many_selected', { max: MAX_SELECTED });
    return change({ selected: next }, { remember: false });
  }

  /**
   * Apply one navigation from the user or the model.
   * @returns `{ status: 'ok', view }` or `{ status: <reason> }` with the view unchanged.
   */
  async function navigate(action, value, { libraryId: target, signal } = {}) {
    switch (action) {
      case 'search': {
        const query = typeof value === 'string' ? value.trim().slice(0, 1024) : '';
        await search(query, 0, 1, state.sort, state.vl, signal);   // reject a malformed expression before switching
        return change({ query, offset: 0, bookId: null });
      }
      case 'next': {
        const { total } = await page(signal);
        if (state.offset + state.num >= total) return fail('no_next_page');
        return change({ offset: state.offset + state.num, bookId: null });
      }
      case 'previous':
        if (state.offset === 0) return fail('no_previous_page');
        return change({ offset: Math.max(0, state.offset - state.num), bookId: null });
      case 'page': {
        const number = Number(value);
        const { total } = await page(signal);
        const last = Math.max(1, Math.ceil(total / state.num));
        if (!Number.isSafeInteger(number) || number < 1 || number > last) return fail('no_such_page');
        return change({ offset: (number - 1) * state.num, bookId: null });
      }
      case 'sort': {
        const [field, order] = String(value ?? '').split('.');
        const { sorts } = await meta(libraryId(), signal);
        if (!sorts.some(s => s.field === field) || !['asc', 'desc'].includes(order)) return fail('unsupported_sort', { sorts: sorts.map(s => s.field) });
        return change({ sort: `${field}.${order}`, offset: 0, bookId: null });
      }
      case 'size': {
        const num = Number(value);
        if (!PAGE_SIZES.includes(num)) return fail('unsupported_size');
        return change({ num, offset: Math.floor(state.offset / num) * num });
      }
      case 'vl': {
        const name = typeof value === 'string' ? value : '';
        if (name && !(await meta(libraryId(), signal)).virtualLibraries.includes(name)) return fail('virtual_library_not_found');
        return change({ vl: name, offset: 0, bookId: null });
      }
      case 'filter':
        if (!VERDICT_FILTERS.includes(value ?? '')) return fail('unsupported_filter', { filters: VERDICT_FILTERS.filter(Boolean) });
        return change({ filter: value ?? '', offset: 0, bookId: null });
      case 'select':
        return select(value);
      case 'detail': {
        const id = Number(value);
        if (!Number.isSafeInteger(id) || id <= 0) return fail('invalid_book');
        const library = target && LIBRARY.test(target) ? target : libraryId();
        if (!await exists(library, id, signal)) return fail('book_not_found');
        return change(library === libraryId() ? { bookId: id }
          : { libraryId: library, vl: '', query: '', offset: 0, filter: '', selected: [], bookId: id });
      }
      case 'list':
        if (state.bookId === null) return { status: 'ok', view: view() };
        return change({ bookId: null });
      case 'back': {
        const previous = history.pop();
        if (!previous) return fail('no_history');
        state = { ...previous, selected: previous.libraryId === state.libraryId ? state.selected : [], version: state.version + 1 };
        cache = null;
        return { status: 'ok', view: view() };
      }
      case 'library': {
        if (typeof value !== 'string' || !LIBRARY.test(value)) return fail('invalid_library');
        const { libraries } = await runtime.client().libraryInfo(signal);
        if (!Object.hasOwn(libraries, value)) return fail('library_not_found');
        return change({ libraryId: value, vl: '', query: '', offset: 0, filter: '', selected: [], bookId: null });
      }
      case 'refresh':
        scan = null;
        metas.delete(libraryId());
        return change({}, { remember: false });
      default:
        return fail('unsupported_action');
    }
  }

  return {
    view,
    page,
    meta,
    navigate,
    /** The panel polls this; a recent poll marks the panel open. */
    seen() { seenAt = now(); },
    /** Drop cached books and verdicts and tell open panels to reload, after a write. */
    invalidate() { state = { ...state, version: state.version + 1 }; cache = null; scan = null; },
    /** A book was deleted: close it, unselect it, keep "back" from reopening it, and reload. */
    removed(library, id) {
      const here = library === libraryId();
      for (const entry of history) if (entry.bookId === id && (entry.libraryId || runtime.libraryId()) === library) entry.bookId = null;
      state = { ...state, ...(here ? { bookId: state.bookId === id ? null : state.bookId, selected: state.selected.filter(s => s !== id) } : {}), version: state.version + 1 };
      cache = null; scan = null;
    },
  };
}
