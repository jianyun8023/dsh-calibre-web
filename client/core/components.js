import { LIBRARY } from '../../src/shared/library.mjs';
import { h, Fragment, useState, P } from './react.js';
import { VERDICTS, RULE_LABEL } from './labels.js';
import { thumbProps } from './api.js';
import { stars } from './format.js';

const svg = (size, ...children) => h('svg', {
  width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
}, ...children);
const LibraryIcon = ({ size = 16 }) => svg(size,
  h('path', { d: 'M12 6Q7 3 2 4v14q5-1 10 2 5-3 10-2V4q-5-1-10 2v14' }),
  h('path', { d: 'M15 4h4v8l-2-1.5-2 1.5z', fill: 'currentColor', stroke: 'none' }));
const ReloadIcon = () => svg(16, h('path', { d: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7' }));

const Stars = ({ rating }) => h('span', { className: 'dcl-stars', role: 'img', 'aria-label': `${rating} 星` }, stars(rating));
const Tag = ({ tone, children }) => h('span', { className: 'dcw-tag', 'data-tone': tone }, children);
const Verdict = ({ verdict, count }) => VERDICTS[verdict] ? h(Tag, { tone: VERDICTS[verdict].tone },
  VERDICTS[verdict].label, count != null ? h('b', null, count) : null) : null;
const Button = ({ primary, ghost, danger, size, icon, children, ...props }) => h('button', { type: 'button', className: 'dcw-btn',
  ...(primary ? { 'data-primary': '' } : {}), ...(ghost ? { 'data-ghost': '' } : {}), ...(danger ? { 'data-danger': '' } : {}), ...(size ? { 'data-size': size } : {}), ...props }, icon ?? null, children);
/** A DSH product icon by name, or `fallback` when the primitives are unavailable. */
const Icon = ({ name, size = 16, fallback = null }) => {
  const C = P[`Icon${name}OutlineRegular`] ?? P[`Icon${name}Regular`];
  return C ? h(C, { size }) : fallback;
};
const Chevron = ({ dir = 'Down', size = 12 }) => h(Icon, { name: 'Chevron' + dir, size,
  fallback: svg(size, h('path', { d: { Down: 'M6 9l6 6 6-6', Left: 'M15 6l-6 6 6 6', Right: 'M9 6l6 6-6 6' }[dir] })) });
const SparkleIcon = ({ size = 14 }) => h(Icon, { name: 'Sparkle', size, fallback: svg(size, h('path', { d: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z' })) });

/**
 * A compact dropdown: DSH's Menu when available, otherwise a native select
 * under the same trigger. `options` are `{ value, label }`.
 */
function Dropdown({ value, options, onChange, disabled, label, align = 'start', format = (o) => o?.label ?? '' }) {
  const [open, setOpen] = useState(false);
  const index = Math.max(0, options.findIndex(o => o.value === value));
  const current = options[index];
  const face = h(Fragment, null, h('span', null, format(current)), h(Chevron, { size: 12 }));
  if (!P.Menu) {
    return h('label', { className: 'dcl-drop dcl-drop-native', title: label }, face,
      h('select', { 'aria-label': label, value, disabled, onChange: e => onChange(e.target.value) },
        ...options.map(o => h('option', { key: o.value, value: o.value }, o.label))));
  }
  return h(P.Menu, {
    open, onClose: () => setOpen(false), align, portal: true, autoFocus: true, selection: 'check',
    items: options.map((o, i) => ({ id: 'o' + i, label: o.label })), selectedId: 'o' + index,
    onSelect: (id) => { setOpen(false); const o = options[Number(id.slice(1))]; if (o && o.value !== value) onChange(o.value); },
    anchor: h('button', { type: 'button', className: 'dcl-drop', disabled, title: label, 'aria-label': `${label}：${current?.label ?? ''}`,
      'aria-haspopup': 'menu', 'aria-expanded': open, onClick: () => setOpen(o => !o),
      onKeyDown: (e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true); } } }, face),
  });
}

function Cover({ libraryId, id, large, hasCover = true }) {
  const [failed, setFailed] = useState(false);
  const className = 'dcw-cover' + (large ? ' dcw-cover-lg' : '');
  if (!hasCover || failed || !LIBRARY.test(libraryId || '')) return h('span', { className, 'aria-hidden': true }, h(LibraryIcon, { size: large ? 24 : 16 }));
  return h('img', { className, ...thumbProps(libraryId, id, large ? 76 : 30), alt: '', loading: 'lazy', onError: () => setFailed(true) });
}

function AuditSummary({ counts }) {
  const verdicts = ['delete', 'fix', 'review', 'ok'].filter(v => Number.isFinite(counts?.[v]));
  const total = verdicts.reduce((sum, v) => sum + counts[v], 0);
  if (!total) return null;
  return h('div', { className: 'dcw-summary' },
    h('div', { className: 'dcw-counts' }, ...verdicts.map(v =>
      h(Verdict, { key: v, verdict: v, count: counts[v] }))),
    h('div', { className: 'dcw-bar', 'aria-hidden': true }, ...verdicts.map(v =>
      h('span', { key: v, 'data-v': v, style: { flex: counts[v] } }))));
}

function FixDiff({ book, changes }) {
  const rows = [];
  if ('title' in changes) rows.push(h('div', { key: 't' }, '书名：', h('span', { className: 'dcw-old' }, book.title || ''), ' → ', changes.title));
  if ('tags' in changes) {
    const removed = (book.tags ?? []).filter(tag => !changes.tags.includes(tag));
    rows.push(h('div', { key: 'g' }, removed.length ? ['删除标签：', ...removed.map((tag, i) => h('span', { key: i, className: 'dcw-old' }, (i ? '、' : '') + tag))]
      : '标签：' + (changes.tags.join('、') || '（清空）')));
  }
  if ('publisher' in changes) rows.push(h('div', { key: 'p' }, '出版社：', h('span', { className: 'dcw-old' }, book.publisher || '（网址）'), ' → ', changes.publisher || '（清空）'));
  if ('series' in changes) rows.push(h('div', { key: 's' }, '丛书：', changes.series, 'seriesIndex' in changes ? ` 第 ${changes.seriesIndex} 册` : ''));
  return h('div', { className: 'dcw-diff' }, ...rows);
}

function IssueList({ issues }) {
  if (!issues?.length) return h('div', { className: 'dcw-muted' }, '没有发现问题');
  return h('ul', { className: 'dcw-issues' }, ...issues.map((issue, i) => h('li', { key: i },
    h(Verdict, { verdict: issue.level }), h('span', null, RULE_LABEL[issue.rule] || issue.rule),
    issue.detail ? h('span', { className: 'dcw-muted dcw-ellipsis' }, issue.detail) : null)));
}
/** `display` is the cover's usual width in CSS pixels. */
function BookCover({ libraryId, book, display = 160, badge, corner }) {
  const [failed, setFailed] = useState(false);
  const show = book.hasCover !== false && !failed && LIBRARY.test(libraryId || '');
  return h('span', { className: 'dcl-cover' },
    show ? h('img', { ...thumbProps(libraryId, book.id, display), alt: '', loading: 'lazy', decoding: 'async', onError: () => setFailed(true) })
      : h('span', { className: 'dcl-cover-fallback', 'aria-hidden': true }, h(LibraryIcon, { size: display < 80 ? 14 : 22 }),
        display >= 80 ? h('span', null, book.title || `#${book.id}`) : null),
    badge ? h('span', { className: 'dcl-badge' }, badge) : null,
    corner ? h('span', { className: 'dcl-corner' }, corner) : null);
}

export { LibraryIcon, Stars, Tag, Verdict, Button, Cover, AuditSummary, FixDiff, IssueList, BookCover, svg, Icon, Chevron, SparkleIcon, Dropdown, ReloadIcon };
