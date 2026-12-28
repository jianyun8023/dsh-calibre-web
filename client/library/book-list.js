import { h, Fragment, useEffect, useMemo, useRef, useState } from '../core/react.js';
import { FILTER_LABELS } from '../core/labels.js';
import { api } from '../core/api.js';
import { useStore } from '../core/hooks.js';
import { svg, Verdict, Button, Icon, Chevron, SparkleIcon, Dropdown, BookCover } from '../core/components.js';
import { quoteSearch, stars } from '../core/format.js';
import { library, ui, setUi } from '../core/library-state.js';

const SORT_LABELS = { timestamp: '添加日期', sort: '书名', author_sort: '作者', pubdate: '出版日期', rating: '评分', series: '丛书',
  publisher: '出版方', last_modified: '修改日期', tags: '标签', languages: '语言', size: '文件大小', id: '编号', title: '书名', authors: '作者' };
const SORT_ORDER = Object.keys(SORT_LABELS);

function useSelection(page) {
  const selected = page?.view.selected ?? [];
  const set = useMemo(() => new Set(selected), [selected.join(',')]);
  const last = useRef(null);
  function toggle(book, event) {
    const ids = page.books.filter(b => !b.missing).map(b => b.id);
    const index = ids.indexOf(book.id);
    if (event?.shiftKey && last.current !== null && ids.includes(last.current)) {
      const from = ids.indexOf(last.current);
      const range = ids.slice(Math.min(from, index), Math.max(from, index) + 1);
      void library.navigate('select', 'add:' + range.join(','));
    } else {
      void library.navigate('select', (set.has(book.id) ? 'remove:' : 'add:') + book.id);
    }
    last.current = book.id;
  }
  return { set, count: selected.length, toggle };
}

function CheckBox({ checked, label, onChange }) {
  return h('label', { className: 'dcl-check', title: label, onClick: e => e.stopPropagation() },
    h('input', { type: 'checkbox', checked, 'aria-label': label, onChange: () => {}, onClick: e => onChange(e) }));
}

function BookTile({ book, libraryId, selection }) {
  const problem = book.verdict && book.verdict !== 'ok';
  const checked = selection.set.has(book.id);
  return h('div', { className: 'dcl-tile', 'data-selected': checked || undefined, 'data-selecting': selection.count > 0 || undefined },
    h('button', {
      type: 'button', className: 'dcl-tile-open', onClick: () => library.navigate('detail', book.id),
      title: [book.title, book.authors?.join('、')].filter(Boolean).join(' · '),
    },
      h(BookCover, { libraryId, book, badge: problem ? h(Verdict, { verdict: book.verdict }) : null,
        corner: book.series && book.seriesIndex ? `#${book.seriesIndex}` : null }),
      h('span', { className: 'dcl-tile-text' },
        h('span', { className: 'dcl-tile-title' }, book.title || `#${book.id}`),
        h('span', { className: 'dcl-tile-sub' }, book.authors?.join('、') || '\u00a0'))),
    h(CheckBox, { checked, label: `选择《${book.title || book.id}》`, onChange: e => selection.toggle(book, e) }));
}

function SkeletonGrid() {
  return h('div', { className: 'dcl-grid', 'aria-hidden': true }, ...Array.from({ length: 12 }, (_, i) =>
    h('div', { key: i, className: 'dcl-tile dcl-skeleton' }, h('span', { className: 'dcl-cover' }), h('span', { className: 'dcl-skel-line' }), h('span', { className: 'dcl-skel-line dcl-skel-short' }))));
}

const LIST_COLUMNS = [['title', '书名', 'sort'], ['authors', '作者', 'author_sort'], ['series', '丛书', 'series'],
  ['publisher', '出版方', 'publisher'], ['year', '出版年', 'pubdate'], ['rating', '评分', 'rating'], ['quality', '结论', null]];

function BookTable({ page, selection, busy }) {
  const sortable = new Set(page.sorts.map(s => s.field));
  const [field, order] = page.view.sort.split('.');
  const ids = page.books.filter(b => !b.missing).map(b => b.id);
  const all = ids.length > 0 && ids.every(id => selection.set.has(id));
  const headerSort = (sortField) => () => library.navigate('sort', `${sortField}.${field === sortField && order === 'asc' ? 'desc' : 'asc'}`);
  const cell = (key, props, ...children) => h('td', { 'data-col': key, ...props }, ...children);
  return h('table', { className: 'dcl-table' },
    h('colgroup', null, h('col', { 'data-col': 'check' }), h('col', { 'data-col': 'cover' }), ...LIST_COLUMNS.map(([key]) => h('col', { key, 'data-col': key }))),
    h('thead', null, h('tr', null,
      h('th', { 'data-col': 'check' }, h('input', { type: 'checkbox', checked: all, 'aria-label': '选择本页全部',
        onChange: () => library.navigate('select', (all ? 'remove:' : 'add:') + ids.join(',')) })),
      h('th', { 'data-col': 'cover' }),
      ...LIST_COLUMNS.map(([key, label, sortField]) => h('th', { key, scope: 'col', 'data-col': key,
        'aria-sort': field === sortField ? (order === 'asc' ? 'ascending' : 'descending') : undefined },
        sortField && sortable.has(sortField)
          ? h('button', { type: 'button', className: 'dcl-th-sort', disabled: busy, onClick: headerSort(sortField) },
            label, field === sortField ? (order === 'asc' ? ' ↑' : ' ↓') : '')
          : key === 'quality' ? h('span', { className: 'dcl-score' }, label, h('span', null, '质量分')) : label)))),
    h('tbody', null, ...page.books.filter(b => !b.missing).map(book => h('tr', { key: book.id, 'data-selected': selection.set.has(book.id) || undefined },
      cell('check', null, h('input', { type: 'checkbox', checked: selection.set.has(book.id), 'aria-label': `选择《${book.title}》`,
        onChange: () => {}, onClick: e => selection.toggle(book, e) })),
      cell('cover', null, h(BookCover, { libraryId: page.view.libraryId, book, display: 26 })),
      cell('title', { title: book.title }, h('button', { type: 'button', className: 'dcl-link-strong', onClick: () => library.navigate('detail', book.id) }, book.title || `#${book.id}`),
        h('span', { className: 'dcl-tile-sub' }, book.authors?.join('、'))),
      cell('authors', { className: 'dcw-secondary', title: book.authors?.join('、') }, book.authors?.join('、')),
      cell('series', { className: 'dcw-secondary' }, book.series ? `${book.series}${book.seriesIndex ? ` #${book.seriesIndex}` : ''}` : ''),
      cell('publisher', { className: 'dcw-secondary', title: book.publisher }, book.publisher),
      cell('year', { className: 'dcw-secondary' }, book.year && book.year >= 1000 ? book.year : ''),
      cell('rating', null, book.rating ? h('span', { className: 'dcl-stars', role: 'img', 'aria-label': `${book.rating} 星` }, stars(book.rating)) : null),
      cell('quality', null, h('span', { className: 'dcl-score' },
        h(Verdict, { verdict: book.verdict }), h('strong', null, book.score ?? '–')))))));
}

function Pager({ view, total, shown, sizes, busy }) {
  const pages = Math.max(1, Math.ceil(total / view.num));
  const [text, setText] = useState(String(view.pageNumber));
  useEffect(() => setText(String(view.pageNumber)), [view.pageNumber]);
  const go = (event) => { event.preventDefault(); const n = Number(text); if (n >= 1 && n <= pages && n !== view.pageNumber) void library.navigate('page', n); else setText(String(view.pageNumber)); };
  const first = total ? view.offset + 1 : 0;
  const last = Math.min(total, view.offset + shown);
  return h('nav', { className: 'dcl-pager', 'aria-label': '翻页' },
    h('span', { className: 'dcl-pager-info' }, total ? `${first}–${last} / ${total} 本` : ''),
    h(Dropdown, { label: '每页数量', value: String(view.num), disabled: busy, align: 'end', format: o => `每页 ${o?.label ?? ''}`,
      options: (sizes ?? [24, 48, 96]).map(n => ({ value: String(n), label: String(n) })), onChange: v => library.navigate('size', v) }),
    pages > 1 ? h(Fragment, null,
      h('button', { type: 'button', className: 'dcl-icon', disabled: busy || view.pageNumber <= 1, 'aria-label': '上一页', title: '上一页', onClick: () => library.navigate('previous') }, h(Chevron, { dir: 'Left', size: 14 })),
      h('form', { className: 'dcl-page-jump', onSubmit: go },
        h('input', { type: 'number', min: 1, max: pages, value: text, style: { width: `calc(${String(pages).length}ch + 16px)` }, 'aria-label': `页码，共 ${pages} 页`, onChange: e => setText(e.target.value), onBlur: go }),
        h('span', null, `/ ${pages}`)),
      h('button', { type: 'button', className: 'dcl-icon', disabled: busy || view.pageNumber >= pages, 'aria-label': '下一页', title: '下一页', onClick: () => library.navigate('next') }, h(Chevron, { dir: 'Right', size: 14 }))) : null);
}

function SearchBox({ view, busy }) {
  const [text, setText] = useState(view?.query ?? '');
  const [groups, setGroups] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const last = useRef(view?.query ?? '');
  useEffect(() => { if (view && view.query !== last.current) { last.current = view.query; setText(view.query); } }, [view?.query]);
  useEffect(() => {
    const q = text.trim();
    if (!q || q.includes(':') || q === view?.query) { setGroups([]); return undefined; }
    const abort = new AbortController();
    const timer = setTimeout(() => api('suggest?q=' + encodeURIComponent(q), abort.signal).then(r => { setGroups(r.groups); setActive(-1); }, () => {}), 220);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [text]);
  const flat = groups.flatMap(g => g.items.map(name => ({ field: g.field, label: g.label, name })));
  const run = (query) => { setOpen(false); setActive(-1); setGroups([]); void library.navigate('search', query); };
  const choose = (item) => { const q = `${item.field}:${quoteSearch(item.name)}`; setText(q); run(q); };
  function onKeyDown(event) {
    if (!open || !flat.length || event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(i => (i + 1) % flat.length); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(i => (i <= 0 ? flat.length : i) - 1); }
    else if (event.key === 'Escape') setOpen(false);
    else if (event.key === 'Enter' && flat[active]) { event.preventDefault(); choose(flat[active]); }
  }
  useEffect(() => {
    if (open && active >= 0) document.getElementById('dcl-option-' + active)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);
  let index = -1;
  return h('form', { className: 'dcl-search', role: 'search', onSubmit: e => { e.preventDefault(); run(text); } },
    svg(16, h('circle', { cx: 11, cy: 11, r: 7 }), h('path', { d: 'M20 20l-3.5-3.5' })),
    h('input', { type: 'search', value: text, disabled: busy, 'aria-label': '搜索书库', autoComplete: 'off',
      role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': open && flat.length > 0,
      'aria-controls': open && flat.length ? 'dcl-suggest' : undefined,
      'aria-activedescendant': open && flat[active] ? 'dcl-option-' + active : undefined,
      placeholder: '搜索书库', title: '搜索书名、作者或标签，支持 Calibre 语法，如 tags:科幻',
      onChange: e => { setText(e.target.value); setOpen(true); }, onFocus: () => setOpen(true), onBlur: () => setTimeout(() => setOpen(false), 150), onKeyDown }),
    text ? h('button', { type: 'button', className: 'dcl-clear', 'aria-label': '清除搜索', onClick: () => { setText(''); run(''); } }, '×') : null,
    open && flat.length ? h('div', { id: 'dcl-suggest', className: 'dcl-suggest', role: 'listbox' }, ...groups.map(g => h(Fragment, { key: g.field },
      h('div', { className: 'dcl-suggest-group' }, g.label),
      ...g.items.map(name => {
        index++;
        const i = index;
        return h('button', { key: g.field + name, id: 'dcl-option-' + i, tabIndex: -1, type: 'button', role: 'option', 'aria-selected': i === active, className: 'dcl-suggest-item',
          onMouseDown: e => e.preventDefault(), onClick: () => choose({ field: g.field, name }) }, name);
      })))) : null);
}

function Toolbar({ s, libraries, overlay, shown }) {
  const { view, page, busy } = s;
  const { mode, drawer } = useStore(ui);
  const options = Object.entries(libraries ?? {});
  const [field, order] = (view?.sort ?? 'timestamp.desc').split('.');
  const sorts = page?.sorts ?? [];
  const rank = (f) => { const i = SORT_ORDER.indexOf(f); return i < 0 ? SORT_ORDER.length : i; };
  const sortOptions = (sorts.some(o => o.field === field) ? sorts : [{ field, label: field }, ...sorts])
    .map(o => ({ value: o.field, label: SORT_LABELS[o.field] ?? o.label })).sort((x, y) => rank(x.value) - rank(y.value));
  return h('div', { className: 'dcl-toolbar', 'data-detail': page?.detail ? '' : undefined },
    h('button', { type: 'button', className: 'dcl-icon', 'aria-pressed': shown, title: shown ? '收起分类' : '展开分类', 'aria-label': '分类',
      onClick: () => overlay ? ui.set({ drawer: !drawer }) : setUi({ sidebar: !shown }) },
      h(Icon, { name: 'PanelLeft', size: 16, fallback: svg(16, h('rect', { x: 4, y: 5, width: 16, height: 14, rx: 2 }), h('path', { d: 'M10 5v14' })) })),
    h('div', { className: 'dcl-tools dcl-locations' },
      options.length > 1 ? h(Dropdown, { label: '书库', value: view?.libraryId ?? '', disabled: busy,
        options: options.map(([id, name]) => ({ value: id, label: name })), onChange: v => library.navigate('library', v) }) : null,
      page?.virtualLibraries?.length ? h(Dropdown, { label: '虚拟书库', value: view?.vl ?? '', disabled: busy,
        options: [{ value: '', label: '整个书库' }, ...page.virtualLibraries.map(name => ({ value: name, label: name }))], onChange: v => library.navigate('vl', v) }) : null),
    h(SearchBox, { view, busy }),
    h('div', { className: 'dcl-tools dcl-sort' },
      h(Dropdown, { label: '排序', value: field, disabled: busy || !sorts.length, align: 'end', options: sortOptions,
        onChange: v => library.navigate('sort', `${v}.${order}`) }),
      h('button', { type: 'button', className: 'dcl-icon', disabled: busy, title: order === 'asc' ? '升序' : '降序', 'aria-label': order === 'asc' ? '升序，点击改为降序' : '降序，点击改为升序',
        onClick: () => library.navigate('sort', `${field}.${order === 'asc' ? 'desc' : 'asc'}`) },
        svg(16, h('path', { d: order === 'asc' ? 'M12 19V5M7 10l5-5 5 5' : 'M12 5v14M7 14l5 5 5-5' })))),
    h('span', { className: 'dcl-segment', role: 'group', 'aria-label': '视图' },
      h('button', { type: 'button', 'aria-pressed': mode === 'grid', title: '网格', 'aria-label': '网格视图', onClick: () => setUi({ mode: 'grid' }) },
        svg(16, h('rect', { x: 4, y: 4, width: 7, height: 7, rx: 1.5 }), h('rect', { x: 13, y: 4, width: 7, height: 7, rx: 1.5 }), h('rect', { x: 4, y: 13, width: 7, height: 7, rx: 1.5 }), h('rect', { x: 13, y: 13, width: 7, height: 7, rx: 1.5 }))),
      h('button', { type: 'button', 'aria-pressed': mode === 'list', title: '列表', 'aria-label': '列表视图', onClick: () => setUi({ mode: 'list' }) },
        h(Icon, { name: 'FlatList', size: 16, fallback: svg(16, h('path', { d: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01' })) }))));
}

function FilterBar({ s, onAsk, compact }) {
  const { view, page, busy } = s;
  if (!page) return null;
  return h('div', { className: 'dcl-filters' },
    compact ? h(Dropdown, { label: '按审查结论筛选', value: view.filter, disabled: busy,
      options: page.filters.map(value => ({ value, label: value ? FILTER_LABELS[value] : '全部结论' })),
      onChange: value => library.navigate('filter', value) })
    : h('span', { className: 'dcl-filter-options', role: 'group', 'aria-label': '按审查结论筛选' }, ...page.filters.map(f =>
      h('button', { key: f || 'all', type: 'button', className: 'dcl-filter', 'aria-pressed': view.filter === f, disabled: busy,
        'data-verdict': f || undefined, onClick: () => library.navigate('filter', f) }, FILTER_LABELS[f] ?? f))),
    view.filter && page.filterInfo?.limited ? h('span', { className: 'dcw-hint' }, `只检查了前 ${page.filterInfo.scanned} 本（共 ${page.filterInfo.total} 本）`) : null,
    h('button', { type: 'button', className: 'dcl-ask', onClick: () => onAsk(view.filter
      ? `审查书库面板当前页的书（筛选：${FILTER_LABELS[view.filter]}），按待删除、待修正、待复核分组说明原因，并给出修正建议。`
      : '审查书库面板当前页的书，按待删除、待修正、待复核分组说明原因，并给出修正建议。') }, h(SparkleIcon, { size: 15 }), '让 AI 审查本页'));
}

function SelectionBar({ page, selection, onAsk }) {
  if (!selection.count) return null;
  const ids = page.books.filter(b => !b.missing).map(b => b.id);
  const allOnPage = ids.every(id => selection.set.has(id));
  return h('div', { className: 'dcl-selection', role: 'region', 'aria-label': '已选书籍' },
    h('strong', null, `已选 ${selection.count} 本`),
    h(Button, { size: 'sm', icon: h(SparkleIcon, { size: 13 }), onClick: () => onAsk(`审查我在书库里选中的 ${selection.count} 本书，按待删除、待修正、待复核分组说明原因，并给出修正建议。`) }, '让 AI 审查'),
    h(Button, { size: 'sm', onClick: () => onAsk(`为我在书库里选中的 ${selection.count} 本书给出处置建议：每本建议删除、修改或保留并说明理由，用处置卡片让我决定。拿不准的先问我。`) }, '让 AI 给出处置建议'),
    h('span', { className: 'dcl-spacer' }),
    !allOnPage ? h(Button, { size: 'sm', ghost: true, onClick: () => library.navigate('select', 'add:' + ids.join(',')) }, '全选本页') : null,
    h(Button, { size: 'sm', ghost: true, onClick: () => library.navigate('select', 'clear') }, '清除选择'));
}

export { useSelection, BookTile, SkeletonGrid, BookTable, Pager, Toolbar, FilterBar, SelectionBar };
