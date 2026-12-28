import { h, Fragment, useEffect, useState } from '../core/react.js';
import { api, statusText } from '../core/api.js';
import { stored, store } from '../core/store.js';
import { svg, LibraryIcon } from '../core/components.js';
import { languageName, categoryQuery } from '../core/format.js';
import { library, ui } from '../core/library-state.js';

const CATEGORY_HIDDEN = new Set(['news', 'identifiers', 'formats']);
const CATEGORY_LABELS = { authors: '作者', tags: '标签', series: '丛书', publisher: '出版方', languages: '语言', rating: '评分', search: '已存搜索' };
const categoryLabel = (c) => CATEGORY_LABELS[c.field] ?? c.name;
const SUGGESTABLE = new Set(['authors', 'tags', 'series', 'publisher']);

function CategorySection({ category, query, open, onToggle, onPick }) {
  const [state, setState] = useState({ items: [], total: 0, loading: false, error: null });
  const [sort, setSort] = useState('popularity');
  const [filter, setFilter] = useState('');
  const [matches, setMatches] = useState(null);
  const load = (offset, replace) => {
    setState(st => ({ ...st, loading: true, error: null }));
    api(`category?key=${category.key}&offset=${offset}&num=${offset ? 100 : 30}&sort=${sort}`).then(
      r => setState(st => ({ items: replace ? r.items : [...st.items, ...r.items], total: r.total, loading: false, error: null })),
      error => setState(st => ({ ...st, loading: false, error })));
  };
  useEffect(() => { if (open) load(0, true); }, [open, sort]);
  useEffect(() => {
    const q = filter.trim();
    if (!q) { setMatches(null); return undefined; }
    const abort = new AbortController();
    const timer = setTimeout(() => api('suggest?q=' + encodeURIComponent(q), abort.signal).then(
      r => setMatches(r.groups.find(g => g.field === category.field)?.items ?? []), () => setMatches([])), 220);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [filter]);
  const items = matches ? matches.map(name => ({ name })) : state.items;
  return h('section', { className: 'dcl-cat' },
    h('button', { type: 'button', className: 'dcl-cat-head', 'aria-expanded': open, onClick: onToggle },
      svg(12, h('path', { d: open ? 'M6 9l6 6 6-6' : 'M9 6l6 6-6 6' })), h('span', null, categoryLabel(category)),
      open && state.total ? h('span', { className: 'dcw-muted' }, state.total) : null),
    open ? h('div', { className: 'dcl-cat-body' },
      SUGGESTABLE.has(category.field) || state.total > 30 ? h('div', { className: 'dcl-cat-tools' },
        SUGGESTABLE.has(category.field) ? h('input', { type: 'search', value: filter, placeholder: '筛选', 'aria-label': `筛选${categoryLabel(category)}`, onChange: e => setFilter(e.target.value) }) : null,
        !matches ? h('button', { type: 'button', className: 'dcl-cat-sort', title: sort === 'popularity' ? '按数量排序，点击改为按名称' : '按名称排序，点击改为按数量',
          onClick: () => setSort(sort === 'popularity' ? 'name' : 'popularity') }, sort === 'popularity' ? '按数量' : '按名称') : null) : null,
      state.error ? h('div', { className: 'dcw-hint dcw-error' }, statusText(state.error.code)) : null,
      h('ul', { className: 'dcl-cat-items' }, ...items.map(item => {
        const q = categoryQuery(category.field, item.name);
        const shown = category.field === 'languages' ? languageName(item.name) : item.name;
        return q ? h('li', { key: item.name }, h('button', { type: 'button', className: 'dcl-cat-item', 'aria-current': query === q || undefined,
          onClick: () => { onPick?.(); void library.navigate('search', query === q ? '' : q); }, title: item.name },
          h('span', { className: 'dcw-ellipsis' }, shown), item.count ? h('span', { className: 'dcw-muted' }, item.count) : null)) : null;
      })),
      !matches && state.items.length < state.total ? h('button', { type: 'button', className: 'dcl-cat-more', disabled: state.loading,
        onClick: () => load(state.items.length, false) }, state.loading ? '加载中…' : `更多（还有 ${state.total - state.items.length}）`) : null,
      matches && matches.length === 0 ? h('div', { className: 'dcw-hint' }, '没有匹配') : null) : null);
}

function CategorySidebar({ page, overlay }) {
  const [open, setOpen] = useState(() => stored('categories', ['tags']));
  const toggle = ({ key, field }) => setOpen(list => {
    const next = list.includes(key) || list.includes(field) ? list.filter(k => k !== key && k !== field) : [...list, key];
    store('categories', next);
    return next;
  });
  const query = page.view.query;
  // As an overlay over the books, picking a category closes it.
  const onPick = overlay ? () => ui.set({ drawer: false }) : undefined;
  return h(Fragment, null,
    overlay ? h('div', { className: 'dcl-backdrop', 'aria-hidden': true, onClick: () => ui.set({ drawer: false }) }) : null,
    h('aside', { className: 'dcl-sidebar', 'data-overlay': overlay || undefined, 'aria-label': '分类',
      onKeyDown: overlay ? (e) => { if (e.key === 'Escape') ui.set({ drawer: false }); } : undefined },
      h('button', { type: 'button', className: 'dcl-cat-item dcl-cat-all', 'aria-current': !query || undefined, onClick: () => { onPick?.(); void library.navigate('search', ''); } },
        h(LibraryIcon), h('span', null, '全部书籍')),
      h('button', { type: 'button', className: 'dcl-cat-item dcl-cat-all', onClick: async () => { onPick?.(); await library.navigate('search', ''); await library.navigate('sort', 'timestamp.desc'); } },
        svg(16, h('circle', { cx: 12, cy: 12, r: 9 }), h('path', { d: 'M12 7v5l3 2' })), h('span', null, '最近添加')),
      ...page.categories.filter(c => !CATEGORY_HIDDEN.has(c.field)).map(c => h(CategorySection, {
        key: c.key, category: c, query, open: open.includes(c.key) || open.includes(c.field), onToggle: () => toggle(c), onPick,
      }))));
}

export { CategorySidebar };
