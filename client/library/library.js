import { h, Fragment, useEffect, useRef } from '../core/react.js';
import { FILTER_LABELS } from '../core/labels.js';
import { statusText } from '../core/api.js';
import { useStore, useApi, useWidth } from '../core/hooks.js';
import { LibraryIcon, Button, Verdict } from '../core/components.js';
import { library, ui } from '../core/library-state.js';
import { useSelection, BookTile, SkeletonGrid, BookTable, Pager, Toolbar, FilterBar, SelectionBar } from './book-list.js';
import { CategorySidebar } from './categories.js';
import { LibraryBookDetail } from './detail.js';

function LibraryMain({ hidden, onAsk }) {
  const s = useStore(library.store);
  const { mode, sidebar, drawer } = useStore(ui);
  useEffect(() => library.mount(), []);
  const libraries = useApi(s.error?.code === 'not_configured' ? null : 'libraries');
  const { page, error, busy } = s;
  const selection = useSelection(page);
  const scroll = useRef(null);
  const root = useRef(null);
  const width = useWidth(root);
  const overlay = width > 0 && width <= 720;
  // Until the user toggles it, the category list shows only when the books keep room for a few columns.
  const sidebarShown = overlay ? drawer : (sidebar ?? width >= 960);
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [page?.view.version && `${page.view.offset}:${page.view.query}:${page.view.bookId}:${page.view.filter}:${page.view.vl}:${page.view.sort}`]);
  if (error?.code === 'not_configured') {
    return h('div', { className: 'dcl-main', ref: root, hidden }, h('div', { className: 'dcl-state' }, h(LibraryIcon, { size: 36 }), h('strong', null, '尚未连接书库'), h('span', null, '请在「设置 → Calibre 书库」中填写 Calibre 地址。')));
  }
  let body;
  if (error && !page) {
    body = h('div', { className: 'dcl-state' }, h('span', { className: 'dcw-error' }, statusText(error.code) || '读不到书库'),
      h(Button, { onClick: () => library.reload() }, '重试'));
  } else if (!page) {
    body = h(SkeletonGrid);
  } else if (page.detail) {
    body = h(LibraryBookDetail, { page, busy, onAsk });
  } else if (!page.books.length) {
    body = h('div', { className: 'dcl-state', role: 'status' }, h(LibraryIcon, { size: 36 }),
      h('strong', null, page.view.query || page.view.filter ? '没有找到符合条件的书' : '书库里还没有书'),
      page.view.query ? h(Button, { onClick: () => library.navigate('search', '') }, '清除搜索') : null,
      page.view.filter ? h(Button, { onClick: () => library.navigate('filter', '') }, '取消筛选') : null);
  } else if (mode === 'list') {
    body = h(BookTable, { page, selection, busy });
  } else {
    body = h('div', { className: 'dcl-grid', 'aria-busy': s.loading || busy }, ...page.books.filter(b => !b.missing).map(book =>
      h(BookTile, { key: book.id, book, libraryId: page.view.libraryId, selection })));
  }
  return h('div', { className: 'dcl-main', ref: root, hidden, 'data-loading': (s.loading || busy) && page ? '' : undefined },
    h(Toolbar, { s, libraries: libraries.data?.libraries, overlay, shown: sidebarShown }),
    s.notice ? h('div', { className: 'dcl-notice', role: 'status', 'data-tone': s.noticeTone === 'info' ? 'info' : undefined }, s.notice, h('button', { type: 'button', className: 'dcl-clear', 'aria-label': '关闭', onClick: () => library.notice('') }, '×')) : null,
    page && !page.detail ? h(FilterBar, { s, onAsk, compact: width < 560 }) : null,
    h('div', { className: 'dcl-body' },
      sidebarShown && page ? h(CategorySidebar, { page, overlay }) : null,
      h('div', { className: 'dcl-content' },
        page && !page.detail ? h(SelectionBar, { page, selection, onAsk }) : null,
        h('div', { className: 'dcl-scroll', ref: scroll }, body),
        page && !page.detail && page.books.length ? h(Pager, { view: page.view, total: page.total, shown: page.books.length, sizes: page.pageSizes, busy }) : null)));
}

function QualitySummary() {
  const { page } = useStore(library.store);
  if (!page || page.detail) return null;
  const scope = [page.view.vl, page.view.query ? '搜索结果' : '', page.view.filter ? FILTER_LABELS[page.view.filter] : ''].filter(Boolean).join(' · ');
  const counts = ['delete', 'fix', 'review'].filter(v => page.counts?.[v]);
  return h(Fragment, null,
    h('span', { className: 'dsh-calibre-quality' },
      scope ? h('span', { className: 'dcw-ellipsis', title: scope }, scope) : null,
      h('span', { className: 'dcl-total' }, h('strong', null, page.total), ' 本')),
    counts.length ? h('span', { className: 'dcl-pagecounts', title: `规则 v${page.ruleVersion}，只统计本页` }, '本页',
      ...counts.map(v => h(Verdict, { key: v, verdict: v, count: page.counts[v] }))) : null);
}

export { LibraryMain, QualitySummary };
