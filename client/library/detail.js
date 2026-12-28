import { DIMENSIONS, BOXSET_TAG } from '../../src/shared/rules.mjs';
import { h, Fragment, useEffect, useState, P } from '../core/react.js';
import { submit, statusText } from '../core/api.js';
import { LibraryIcon, Verdict, Button, Icon, Chevron, SparkleIcon, FixDiff, IssueList, BookCover } from '../core/components.js';
import { languageName, quoteSearch, realDate, formatDate, formatMonth, formatSize, stars } from '../core/format.js';
import { library } from '../core/library-state.js';
import { EditBook } from './editor.js';

const READABLE = ['EPUB', 'KEPUB', 'AZW3', 'MOBI', 'AZW', 'FB2', 'HTMLZ', 'TXT', 'TXTZ', 'DOCX', 'RTF', 'ODT', 'CBZ', 'CBR'];
const IDENTIFIER_LINKS = {
  isbn: v => `https://www.worldcat.org/isbn/${v}`, douban: v => `https://book.douban.com/subject/${v}/`,
  amazon: v => `https://www.amazon.com/dp/${v}`, amazon_cn: v => `https://www.amazon.cn/dp/${v}`,
  goodreads: v => `https://www.goodreads.com/book/show/${v}`, google: v => `https://books.google.com/books?id=${v}`,
};

function FieldLink({ field, value, children }) {
  return h('button', { type: 'button', className: 'dcl-inline-link', title: `查看${children ?? value}的书`,
    onClick: () => library.navigate('search', `${field}:${quoteSearch(value)}`) }, children ?? value);
}

const IDENTIFIER_LABELS = { isbn: 'ISBN', douban: '豆瓣', amazon: 'Amazon', amazon_cn: '亚马逊中国', goodreads: 'Goodreads', google: 'Google Books', mobi_asin: 'ASIN', asin: 'ASIN' };
const paragraphs = (text) => String(text).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);

function identifierLink(type, value) {
  const make = IDENTIFIER_LINKS[type];
  return make && /^[\w.-]{1,100}$/.test(value) ? make(encodeURIComponent(value)) : null;
}

function readerUrl(calibreUrl, libraryId, book) {
  const format = READABLE.find(f => book.formats?.includes(f));
  return format && calibreUrl ? `${calibreUrl}#${new URLSearchParams({ book_id: String(book.id), fmt: format, library_id: libraryId, mode: 'read_book' })}` : null;
}

function RelatedRow({ title, books, libraryId, more }) {
  if (!books?.length) return null;
  return h('section', { className: 'dcl-section' },
    h('div', { className: 'dcw-head' }, h('h3', null, title), more ? h('button', { type: 'button', className: 'dcw-link dcw-muted', onClick: more }, '查看全部') : null),
    h('div', { className: 'dcl-related' }, ...books.map(book => h('button', { key: book.id, type: 'button', className: 'dcl-related-item',
      onClick: () => library.navigate('detail', book.id), title: book.title },
      h(BookCover, { libraryId, book, display: 96 }), h('span', { className: 'dcl-tile-title' }, book.title),
      book.seriesIndex && title === '同丛书' ? h('span', { className: 'dcl-tile-sub' }, `#${book.seriesIndex}`) : null))));
}

const DELETE_ERRORS = {
  deletes_disabled: '删除未开启。到 设置 → Calibre 书库 打开“允许删除书籍”后再试。', book_not_found: '这本书已经不在书库里了。',
  forbidden: 'Calibre 拒绝删除：账号没有写权限；匿名访问时需要用 --trusted-ips 放行 DSH 所在机器的 IP。', still_present: 'Calibre 没有删掉这本书，请在 Calibre 里检查。',
  unauthorized: 'Calibre 账号或密码不正确。',
};

/** Confirms moving one book to Calibre's trash, then deletes it through the Host. */
function DeleteBookDialog({ book, libraryId, onClose }) {
  const [state, setState] = useState({ pending: false, error: '' });
  const boxset = book.issues?.some(i => i.rule === 'boxsetTitle') || book.tags?.includes(BOXSET_TAG);
  async function confirm() {
    setState({ pending: true, error: '' });
    try {
      const { ok, body } = await submit('delete', { libraryId, bookId: book.id });
      if (!ok) { setState({ pending: false, error: DELETE_ERRORS[body.error] || statusText(body.error) || '删除失败，请稍后重试。' }); return; }
      onClose();
      library.notice(`已把《${body.title || book.title}》移到 Calibre 回收站，可在 Calibre 桌面版的回收站里恢复。`, 'info');
      await library.reload();
    } catch { setState({ pending: false, error: '删除失败，请检查连接后重试。' }); }
  }
  const close = () => { if (!state.pending) onClose(); };
  const content = h(Fragment, null,
    h('div', { className: 'dcl-confirm-book' },
      h(BookCover, { libraryId, book, display: 48 }),
      h('div', null, h('strong', null, book.title || `#${book.id}`),
        h('span', { className: 'dcw-muted' }, [book.authors?.join('、'), book.formats?.length ? book.formats.join(' ') : '没有书籍文件', `#${book.id}`].filter(Boolean).join(' · ')))),
    h('p', { className: 'dcl-confirm-text' }, '书和它的文件会移到 Calibre 回收站，可以在 Calibre 桌面版的回收站里恢复，Calibre 默认保留 14 天。'),
    boxset ? h('p', { className: 'dcl-confirm-warn' }, '这像是一套书（套装），删除会移走整套的文件。') : null,
    state.error ? h('p', { className: 'dcl-confirm-warn', role: 'alert' }, state.error) : null);
  const footer = h('div', { className: 'dcl-confirm-footer' },
    h(Button, { disabled: state.pending, onClick: close, autoFocus: !P.Modal }, '取消'),
    h(Button, { primary: true, danger: true, disabled: state.pending, onClick: confirm }, state.pending ? '正在删除…' : '移到回收站'));
  if (P.Modal) return h(P.Modal, { open: true, onClose: close, title: '删除这本书？', closeLabel: '关闭', footer }, content);
  return h('div', { className: 'dcl-overlay', role: 'presentation', onClick: close, onKeyDown: e => { if (e.key === 'Escape') close(); } },
    h('div', { className: 'dcl-dialog', role: 'dialog', 'aria-modal': true, 'aria-label': '删除这本书？', onClick: e => e.stopPropagation() },
      h('h2', null, '删除这本书？'), content, footer));
}

function LibraryBookDetail({ page, busy, onAsk }) {
  const book = page.detail;
  const libraryId = page.view.libraryId;
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => { setEditing(false); setDeleting(false); }, [book.id]);
  if (book.missing) return h('div', { className: 'dcl-state' }, '书库里没有这本书，可能已被删除。', h(Button, { onClick: () => library.navigate('list') }, '返回列表'));
  if (editing) return h(EditBook, { book, page, onDone: () => setEditing(false) });
  const reader = readerUrl(page.calibreUrl, libraryId, book);
  const calibreHref = page.calibreUrl ? `${page.calibreUrl}#${new URLSearchParams({ book_id: String(book.id), library_id: libraryId, panel: 'book_details' })}` : null;
  const ids = Object.entries(book.identifiers ?? {});
  const fields = [
    book.publisher ? ['出版方', h(FieldLink, { field: 'publisher', value: book.publisher })] : null,
    realDate(book.pubdate) ? ['出版日期', formatMonth(book.pubdate)] : null,
    book.rating ? ['评分', h('span', { className: 'dcl-stars', role: 'img', 'aria-label': `${book.rating} 星` }, stars(book.rating))] : null,
    book.languages?.length ? ['语言', h('span', { className: 'dcw-chips' }, ...book.languages.map(code => h(FieldLink, { key: code, field: 'languages', value: code }, languageName(code))))] : null,
    book.pages ? ['页数', String(book.pages)] : null,
    book.formats?.length ? ['格式', book.formats.map(f => [f, formatSize(book.formatSizes?.[f])].filter(Boolean).join(' ')).join('、')] : null,
    ...(book.custom ?? []).filter(c => c.value !== null && !(c.name === 'ID' && String(c.value) === String(book.id))).map(c => [c.name, Array.isArray(c.value) ? c.value.join('、')
      : c.datatype === 'bool' ? (c.value ? '是' : '否') : c.datatype === 'rating' ? stars(c.value / 2) : c.datatype === 'datetime' ? formatDate(c.value) : String(c.value)]),
    formatDate(book.timestamp) ? ['添加日期', formatDate(book.timestamp)] : null,
    formatDate(book.lastModified) ? ['修改日期', formatDate(book.lastModified)] : null,
    ['编号', `#${book.id}`],
    ids.length ? ['标识符', h('span', { className: 'dcw-chips' }, ...ids.map(([type, value]) => {
      const href = identifierLink(type, value);
      const label = [h('span', { key: 't', className: 'dcl-chip-type' }, IDENTIFIER_LABELS[type] ?? type), h('span', { key: 'v' }, value)];
      return href ? h('a', { key: type, className: 'dcl-chip', href, target: '_blank', rel: 'noopener noreferrer', title: '在新标签页打开' }, ...label)
        : h('span', { key: type, className: 'dcl-chip' }, ...label);
    }))] : null,
  ].filter(Boolean);
  return h('article', { className: 'dcl-detail' },
    deleting ? h(DeleteBookDialog, { book, libraryId, onClose: () => setDeleting(false) }) : null,
    h('div', { className: 'dcl-detail-nav' },
      h(Button, { ghost: true, size: 'sm', disabled: busy, icon: h(Chevron, { dir: 'Left', size: 14 }), onClick: () => library.navigate('list') }, '返回书库'),
      h(Button, { ghost: true, size: 'sm', danger: true, icon: h(Icon, { name: 'Trash', size: 14 }), disabled: busy || !page.allowDeletes,
        title: page.allowDeletes ? '把这本书移到 Calibre 回收站' : '在 设置 → Calibre 书库 打开“允许删除书籍”后可删除', onClick: () => setDeleting(true) }, '删除')),
    h('div', { className: 'dcl-detail-head' },
      h('div', { className: 'dcl-detail-cover' }, h(BookCover, { libraryId, book, display: 180 })),
      h('div', { className: 'dcl-detail-main' },
        h('div', { className: 'dcl-detail-heading' },
          h('h2', null, book.title || `#${book.id}`),
          book.authors?.length ? h('div', { className: 'dcl-detail-authors' }, ...book.authors.map((a, i) => h(Fragment, { key: a },
            i ? h('span', { className: 'dcw-muted' }, ' · ') : null, h(FieldLink, { field: 'authors', value: a })))) : null,
          book.series ? h('div', { className: 'dcl-detail-series' }, h(FieldLink, { field: 'series', value: book.series }), book.seriesIndex ? ` · 第 ${book.seriesIndex} 册` : '') : null),
        h('div', { className: 'dcl-actions' },
          reader ? h('a', { className: 'dcw-btn', 'data-primary': '', href: reader, target: '_blank', rel: 'noopener noreferrer', title: '在 Calibre 自带的阅读器中打开（需要能直接访问 Calibre 服务器）' }, h(LibraryIcon), '阅读') : null,
          h(Button, { icon: h(Icon, { name: 'Edit', size: 14 }), disabled: !page.allowWrites, title: page.allowWrites ? '' : '在 设置 → Calibre 书库 打开“允许写回 Calibre”后可编辑', onClick: () => setEditing(true) }, '编辑'),
          h(Button, { primary: !reader, icon: h(SparkleIcon, { size: 14 }), onClick: () => onAsk(`审查书库里《${book.title}》（编号 ${book.id}）这本书，说明它的问题并给出修正建议。`) }, '让 AI 审查'),
          calibreHref ? h('a', { className: 'dcw-btn', 'data-ghost': '', href: calibreHref, target: '_blank', rel: 'noopener noreferrer', title: '在 Calibre 网页版中打开这本书' },
            h(Icon, { name: 'RightUp', size: 14 }), 'Calibre') : null))),
    h('dl', { className: 'dcl-fields' }, ...fields.map(([k, v]) =>
      h('div', { key: k, 'data-wide': k === '标识符' || undefined }, h('dt', null, k), h('dd', null, v))),
      book.tags?.length ? h('div', { 'data-wide': true }, h('dt', null, '标签'), h('dd', null, h('span', { className: 'dcw-chips' }, ...book.tags.map(t => h('button', { key: t, type: 'button', className: 'dcl-chip', title: '查看这个标签的书',
            onClick: () => library.navigate('search', `tags:${quoteSearch(t)}`) }, t))))) : null),
    book.comments ? h('section', { className: 'dcl-section' }, h('h3', null, '简介'), h('div', { className: 'dcl-comments' }, ...paragraphs(book.comments).map((t, i) => h('p', { key: i }, t)))) : null,
    h('section', { className: 'dcl-section dcl-quality' },
      h('div', { className: 'dcl-quality-head' }, h('h3', null, '书籍质量'),
        h('span', { className: 'dcl-quality-score' }, book.score ?? '–', h('small', null, ' / 100')),
        h(Verdict, { verdict: book.verdict })),
      book.points ? h('div', { className: 'dcl-points' }, ...DIMENSIONS.map(({ id, label, maximum: max }) => h('div', { key: id, className: 'dcl-point' },
        h('span', { className: 'dcw-muted' }, label),
        h('span', { className: 'dcl-meter', 'data-full': (book.points[id] ?? 0) >= max || undefined },
          h('span', { style: { width: `${Math.round((book.points[id] ?? 0) / max * 100)}%` } })),
        h('span', { className: 'dcw-score' }, `${book.points[id] ?? 0}/${max}`)))) : null,
      h(IssueList, { issues: book.issues }),
      book.proposedFix ? h(Fragment, null, h('div', { className: 'dcw-secondary' }, '建议修正'), h(FixDiff, { book, changes: book.proposedFix }),
        h('div', { className: 'dcw-hint' }, '让 AI 审查后会附确认卡片，点击后才写入；也可以直接编辑元数据。')) : null),
    h(RelatedRow, { title: '同丛书', books: book.related?.series, libraryId, more: book.series ? () => library.navigate('search', `series:${quoteSearch(book.series)}`) : null }),
    h(RelatedRow, { title: `${book.authors?.[0] ?? '作者'}的其他书`, books: book.related?.author, libraryId,
      more: book.authors?.[0] ? () => library.navigate('search', `authors:${quoteSearch(book.authors[0])}`) : null }));
}

export { LibraryBookDetail };
