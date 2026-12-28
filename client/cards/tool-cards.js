import { LIBRARY } from '../../src/shared/library.mjs';
import { h, Fragment, useMemo, useState } from '../core/react.js';
import { RULE_LABEL, FILTER_LABELS } from '../core/labels.js';
import { statusText } from '../core/api.js';
import { useApi } from '../core/hooks.js';
import { LibraryIcon, Tag, Verdict, Button, Cover, CountChips, CountBar, FixDiff, IssueList } from '../core/components.js';
import { formatSize } from '../core/format.js';

function BookRow({ book, libraryId, openBook }) {
  const sub = [book.authors?.join('、'), book.issues?.length ? book.issues.map(i => RULE_LABEL[i.rule] || i.rule).join('、') : null].filter(Boolean).join(' · ');
  return h('button', { type: 'button', className: 'dcw-row', title: [book.title, sub, '在书库中打开'].filter(Boolean).join(' · '), onClick: () => openBook(libraryId, book.id) },
    h(Cover, { libraryId, id: book.id, hasCover: book.hasCover !== false }),
    h('span', { className: 'dcw-main' },
      h('span', { className: 'dcw-ellipsis' }, book.title || `#${book.id}`),
      sub ? h('span', { className: 'dcw-muted dcw-ellipsis' }, sub) : null),
    book.verdict ? h(Verdict, { verdict: book.verdict }) : null,
    Number.isFinite(book.score) ? h('span', { className: 'dcw-score' }, book.score) : null);
}

function BookList({ books, libraryId, openBook, useDisclosure, initial = 5 }) {
  const disclosure = useDisclosure ? useDisclosure() : null;
  const [localOpen, setLocalOpen] = useState(false);
  const open = disclosure ? disclosure.expanded : localOpen;
  const toggle = disclosure ? disclosure.toggle : () => setLocalOpen(v => !v);
  const shown = open ? books : books.slice(0, initial);
  return h(Fragment, null,
    h('div', { className: 'dcw-list' }, ...shown.map(book => h(BookRow, { key: book.id, book, libraryId, openBook }))),
    books.length > initial ? h('div', null, h('button', { type: 'button', className: 'dcw-link dcw-muted', 'aria-expanded': open, onClick: toggle },
      open ? '收起' : `展开全部 ${books.length} 本`)) : null);
}

function BookDetail({ book, libraryId, openBook }) {
  const fields = [
    ['作者', book.authors?.join('、')], ['出版社', book.publisher], ['出版年', book.year], ['丛书', book.series],
    ['ISBN', book.isbn], ['标签', book.tags?.join('、')], ['语言', book.languages?.join('、')], ['格式', book.formats?.join('、')],
  ].filter(([, value]) => value !== undefined && value !== null && value !== '');
  return h('div', { className: 'dcw-card' },
    h('div', { className: 'dcw-detail' },
      h(Cover, { libraryId, id: book.id, large: true, hasCover: book.hasCover !== false }),
      h('div', { className: 'dcw-main' },
        h('div', { className: 'dcw-head' }, h('span', { className: 'dcw-title' }, book.title || `#${book.id}`),
          book.verdict ? h(Verdict, { verdict: book.verdict }) : null,
          Number.isFinite(book.score) ? h('span', { className: 'dcw-score' }, `${book.score} 分`) : null),
        h('dl', { className: 'dcw-fields' }, ...fields.flatMap(([k, v]) => [h('dt', { key: k + 't' }, k), h('dd', { key: k + 'd' }, String(v))])))),
    book.comments ? h(FoldedComments, { text: book.comments }) : null,
    book.issues ? h(IssueList, { issues: book.issues }) : null,
    book.proposedFix ? h(Fragment, null, h('div', { className: 'dcw-secondary' }, '建议修正'), h(FixDiff, { book, changes: book.proposedFix })) : null,
    h('div', { className: 'dcw-footer' }, h(Button, { onClick: () => openBook(libraryId, book.id) }, '在书库中打开')));
}

function FoldedComments({ text }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 160;
  return h('div', { className: 'dcw-secondary', style: { whiteSpace: 'pre-wrap' } }, open || !long ? text : text.slice(0, 160) + '…',
    long ? h('button', { type: 'button', className: 'dcw-link dcw-muted', 'aria-expanded': open, style: { marginInlineStart: '8px' }, onClick: () => setOpen(v => !v) }, open ? '收起' : '展开') : null);
}

/** Books by id from the Host, for cards whose data holds only ids. */
function useBooks(libraryId, ids) {
  const key = ids.slice(0, 60).join(',');
  const path = key ? `books?ids=${key}${libraryId ? '&library=' + encodeURIComponent(libraryId) : ''}` : null;
  return useApi(path);
}

// MARK: tool result cards

function parseResult(block) {
  if (block?.meta && typeof block.meta === 'object') return block.meta;
  const text = (block?.content ?? []).find(part => part?.type === 'text')?.text;
  try { return text ? JSON.parse(text) : null; } catch { return null; }
}

const TOOL_TITLES = {
  calibre_current_page: '读取书库当前页', calibre_get_book: '读取书籍', calibre_audit_page: '审查当前页',
  calibre_audit_library: '审查书库', calibre_quality_rules: '读取审查规则', calibre_navigate: '操作书库',
  calibre_book_evidence: '读取版权页', calibre_catalog_lookup: '查询豆瓣', calibre_propose_changes: '提出修改', calibre_propose_decisions: '给出处置建议',
  calibre_search: '搜索书库',
};

function ToolRowText({ toolName, text, error }) {
  return h('div', { className: 'dcw-toolrow' }, h(LibraryIcon, { size: 14 }),
    h('span', null, TOOL_TITLES[toolName] || toolName), text ? h('span', { className: error ? 'dcw-error' : '' }, '· ' + text) : null);
}

function PageCard({ data, openBook, useDisclosure, title }) {
  const ids = data.visibleBookIds ?? [];
  const books = useBooks(data.libraryId, ids);
  const where = [data.virtualLibrary ? `虚拟书库“${data.virtualLibrary}”` : null, data.query ? `搜索“${data.query}”` : '全部图书',
    data.verdictFilter ? `筛选：${FILTER_LABELS[data.verdictFilter] ?? data.verdictFilter}` : null,
    data.pageNumber ? `第 ${data.pageNumber}${data.pageCount ? ` / ${data.pageCount}` : ''} 页` : null,
    Number.isFinite(data.total) ? `共 ${data.total} 本` : null,
    data.selectedBookIds?.length ? `已选 ${data.selectedBookIds.length} 本` : null].filter(Boolean).join(' · ');
  const list = books.data?.books?.filter(b => !b.missing) ?? ids.map(id => ({ id }));
  return h('div', { className: 'dcw-card' },
    h('div', { className: 'dcw-head' }, h(LibraryIcon), h('span', { className: 'dcw-title' }, title), h('span', { className: 'dcw-muted' }, where)),
    data.openBookId ? h('div', { className: 'dcw-secondary' }, '已打开书籍 ', h('button', { type: 'button', className: 'dcw-link', onClick: () => openBook(data.libraryId, data.openBookId) },
      data.openBook?.title ? `《${data.openBook.title}》` : `#${data.openBookId}`)) : null,
    ids.length ? h(BookList, { books: list, libraryId: data.libraryId, openBook, useDisclosure }) : h('div', { className: 'dcw-muted' }, '这一页没有书'));
}

function SearchCard({ data, openBook, useDisclosure }) {
  const list = (data.books ?? []).filter(b => !b.missing);
  const where = [data.virtualLibrary ? `虚拟书库“${data.virtualLibrary}”` : null, `共 ${data.total ?? 0} 本`,
    list.length && data.total > list.length ? `第 ${data.offset + 1}–${data.offset + list.length} 本` : null].filter(Boolean).join(' · ');
  return h('div', { className: 'dcw-card' },
    h('div', { className: 'dcw-head' }, h(LibraryIcon), h('span', { className: 'dcw-title' }, data.query ? `搜索“${data.query}”` : '全部图书'), h('span', { className: 'dcw-muted' }, where)),
    list.length ? h(BookList, { books: list, libraryId: data.libraryId, openBook, useDisclosure }) : h('div', { className: 'dcw-muted' }, '没有找到书'));
}

function AuditCard({ data, openBook, useDisclosure }) {
  const where = data.page?.query ? `搜索“${data.page.query}”` : '当前页';
  return h('div', { className: 'dcw-card' },
    h('div', { className: 'dcw-head' }, h('span', { className: 'dcw-title' }, '本页质量审查'),
      h('span', { className: 'dcw-muted' }, [where, data.page?.pageNumber ? `第 ${data.page.pageNumber} 页` : null, `规则 v${data.ruleVersion}`].filter(Boolean).join(' · '))),
    h(CountBar, { counts: data.counts }), h(CountChips, { counts: data.counts }),
    data.books?.length ? h(BookList, { books: data.books, libraryId: data.libraryId, openBook, useDisclosure }) : h('div', { className: 'dcw-muted' }, '这一页的书都合格'),
    h(WriteNote, { data }));
}

function WriteNote({ data }) {
  if (data.applyCard) return h('div', { className: 'dcw-hint' }, `${data.applyCard.books} 本书有建议修正，回答末尾会出现确认卡片，点击后才写入。`);
  if (data.writes === 'disabled') return h('div', { className: 'dcw-hint' }, '有建议修正，但写回未开启（设置 → Calibre 书库）。');
  return null;
}

function LibraryCard({ data, openBook, useDisclosure }) {
  const scope = data.scope ?? {};
  const rules = Object.entries(data.byRule ?? {}).sort((a, b) => b[1] - a[1]);
  return h('div', { className: 'dcw-card' },
    h('div', { className: 'dcw-head' }, h('span', { className: 'dcw-title' }, scope.query ? `审查搜索“${scope.query}”` : '全库质量审查'),
      h('span', { className: 'dcw-muted' }, [`读取 ${scope.scanned ?? 0}/${scope.total ?? 0} 本`, data.averageScore !== null && data.averageScore !== undefined ? `平均 ${data.averageScore} 分` : null,
        `规则 v${data.ruleVersion}`].filter(Boolean).join(' · '))),
    scope.truncated ? h('div', { className: 'dcw-hint' }, '只读取了一部分书；需要时让 AI 调大 limit 再审查。') : null,
    h(CountBar, { counts: data.counts }), h(CountChips, { counts: data.counts }),
    rules.length ? h('dl', { className: 'dcw-rule-counts' }, ...rules.map(([rule, n]) => h('div', { key: rule },
      h('dt', null, RULE_LABEL[rule] || rule), h('dd', null, n)))) : null,
    data.duplicateGroups ? h('div', { className: 'dcw-secondary' }, `疑似重复 ${data.duplicateGroups} 组`) : null,
    data.worst?.length ? h(Fragment, null, h('div', { className: 'dcw-secondary' }, '问题最多的书'),
      h(BookList, { books: data.worst, libraryId: scope.libraryId, openBook, useDisclosure })) : null,
    h(WriteNote, { data }));
}

function RulesCard({ data }) {
  const changed = (data.rules ?? []).filter(rule => rule.defaultLevel);
  return h('div', { className: 'dcw-card' },
    h('div', { className: 'dcw-head' }, h('span', { className: 'dcw-title' }, '书籍审查规则'),
      h('span', { className: 'dcw-muted' }, `v${data.ruleVersion}${data.customized ? ' · 已自定义' : ' · CalibreMate 默认'}`)),
    h('div', { className: 'dcw-rules' }, ...(data.rules ?? []).flatMap(rule => [
      h('span', { key: rule.id + 'l' }, RULE_LABEL[rule.id] || rule.label),
      rule.level === 'off' ? h(Tag, { key: rule.id + 'v', tone: 'quiet' }, '已关闭') : h(Verdict, { key: rule.id + 'v', verdict: rule.level }),
    ])),
    h('div', { className: 'dcw-hint' }, `允许的语言：${(data.allowedLanguages ?? []).join('、')}${changed.length ? ` · ${changed.length} 条规则改过等级` : ''}`));
}

function EvidenceCard({ data }) {
  const c = data.copyrightPage ?? {}, o = data.opf ?? {};
  const rows = [['书名', c.title, o.title], ['作者', c.author, (o.creators ?? []).join('、')], ['译者', c.translator, null],
    ['出版社', c.publisher, o.publisher], ['出版时间', c.date, o.date], ['ISBN', c.isbn, o.isbn], ['版次', c.edition, null], ['印次', c.printing, null],
    ['定价', c.price, null], ['丛书', null, o.series ? `${o.series}${o.seriesIndex ? ' #' + o.seriesIndex : ''}` : null]].filter(([, a, b]) => a || b);
  return h('div', { className: 'dcw-card' },
    h('div', { className: 'dcw-head' }, h('span', { className: 'dcw-title' }, '书籍文件证据'),
      h('span', { className: 'dcw-muted' }, [`#${data.id}`, data.format, formatSize(data.bytes), c.found ? '找到版权页' : '没有找到版权页'].filter(Boolean).join(' · '))),
    rows.length ? h('table', { className: 'dcl-evidence' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, '版权页'), h('th', null, 'EPUB 元数据'))),
      h('tbody', null, ...rows.map(([k, a, b]) => h('tr', { key: k }, h('th', null, k), h('td', null, a ?? ''), h('td', null, b ?? ''))))) : h('div', { className: 'dcw-muted' }, '文件里没有可用的元数据'));
}

function CatalogCard({ data }) {
  const MATCH = { same: '一致', partial: '部分一致', different: '不一致', unknown: '未知' };
  return h('div', { className: 'dcw-card' },
    h('div', { className: 'dcw-head' }, h('span', { className: 'dcw-title' }, '豆瓣查询'),
      h('span', { className: 'dcw-muted' }, `${data.by === 'isbn' ? '按 ISBN' : '按书名'}：${data.query ?? ''}`)),
    data.candidates?.length ? h('div', { className: 'dcw-list', style: { margin: 0, gap: '8px' } }, ...data.candidates.map(c => h('div', { key: c.id, className: 'dcw-main' },
      h('span', { className: 'dcw-chips' }, c.url ? h('a', { className: 'dcl-inline-link', href: c.url, target: '_blank', rel: 'noopener noreferrer' }, c.title) : h('strong', null, c.title),
        c.match ? h(Tag, { tone: c.match.likely ? 'success' : 'warning' }, c.match.likely ? '可能是同一本' : '可能不是同一本') : null),
      h('span', { className: 'dcw-muted' }, [(c.authors ?? []).join('、'), c.translators?.length ? `译：${c.translators.join('、')}` : null, c.publisher, c.pubdate, c.isbn ? `ISBN ${c.isbn}` : null].filter(Boolean).join(' · ')),
      c.match ? h('span', { className: 'dcw-hint' }, `书名${MATCH[c.match.title]} · 作者${MATCH[c.match.author]} · ISBN${MATCH[c.match.isbn]}`) : null)))
      : h('div', { className: 'dcw-muted' }, '没有找到候选'));
}

function makeToolView(openBook) {
  return function CalibreToolView({ toolName, phase, block, useDisclosure }) {
    if (phase !== 'result') return h(ToolRowText, { toolName, text: phase === 'start' ? '进行中…' : '' });
    const data = parseResult(block);
    if (block.isError || !data) return h(ToolRowText, { toolName, text: '失败', error: true });
    if (data.status && !['ok', 'audited', 'staged'].includes(data.status) && !data.page && !data.rules) {
      return h(ToolRowText, { toolName, text: statusText(data.status), error: data.status !== 'no_verified_page' });
    }
    const props = { data, openBook, useDisclosure };
    if (toolName === 'calibre_get_book' && data.book) return h(BookDetail, { book: data.book, libraryId: data.libraryId, openBook });
    if (toolName === 'calibre_current_page') return h(PageCard, { ...props, title: '书库当前页' });
    if (toolName === 'calibre_navigate') return h(PageCard, { ...props, title: '书库已切换' });
    if (toolName === 'calibre_search') return h(SearchCard, props);
    if (toolName === 'calibre_audit_page') return h(AuditCard, props);
    if (toolName === 'calibre_audit_library') return h(LibraryCard, props);
    if (toolName === 'calibre_quality_rules') return h(RulesCard, props);
    if (toolName === 'calibre_book_evidence') return h(EvidenceCard, props);
    if (toolName === 'calibre_catalog_lookup') return h(CatalogCard, props);
    if (toolName === 'calibre_propose_decisions') {
      const c = data.counts ?? {};
      return h(ToolRowText, { toolName, text: [c.delete ? `删除 ${c.delete}` : null, c.update ? `修改 ${c.update}` : null, c.keep ? `保留 ${c.keep}` : null].filter(Boolean).join('，') + '，见回答末尾的处置卡片' + (data.settingsHint?.length ? '（部分操作未开启）' : '') });
    }
    if (toolName === 'calibre_propose_changes') return h(ToolRowText, { toolName, text: `${data.changes?.length ?? 0} 项修改，见回答末尾的确认卡片${data.writes === 'disabled' ? '（写回未开启）' : ''}` });
    return h(ToolRowText, { toolName, text: '完成' });
  };
}

// MARK: inline book cards in answers

function parseFence(code) {
  let value;
  try { value = JSON.parse(code); } catch { return null; }
  const ids = Array.isArray(value) ? value : value?.ids ?? (value?.id !== undefined ? [value.id] : null);
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 60 || !ids.every(id => Number.isSafeInteger(id) && id > 0)) return null;
  const libraryId = typeof value?.libraryId === 'string' && LIBRARY.test(value.libraryId) ? value.libraryId : undefined;
  return { ids: [...new Set(ids)], libraryId, title: typeof value?.title === 'string' ? value.title.slice(0, 80) : '' };
}

function makeFenceCard(openBook) {
  return function CalibreBooksFence({ code, streaming, children }) {
    const parsed = useMemo(() => streaming ? null : parseFence(code ?? ''), [code, streaming]);
    const books = useBooks(parsed?.libraryId, parsed?.ids ?? []);
    if (!parsed) return children ?? null;
    if (books.error) return h('div', { className: 'dcw-card' }, h('div', { className: 'dcw-error' }, '读不到书籍：' + statusText(books.error.code)), children);
    const list = books.data?.books ?? [];
    const libraryId = books.data?.libraryId ?? parsed.libraryId;
    const found = list.filter(book => !book.missing);
    if (!books.data) return h('div', { className: 'dcw-card' }, h('div', { className: 'dcw-muted' }, '正在读取书籍…'));
    if (parsed.ids.length === 1 && found[0]) return h(BookDetail, { book: found[0], libraryId, openBook });
    return h('div', { className: 'dcw-card' },
      h('div', { className: 'dcw-head' }, h(LibraryIcon), h('span', { className: 'dcw-title' }, parsed.title || `${found.length} 本书`)),
      h(BookList, { books: found, libraryId, openBook, initial: 8 }),
      found.length < list.length ? h('div', { className: 'dcw-hint' }, `${list.length - found.length} 本书已不存在或无权读取`) : null);
  };
}

export { TOOL_TITLES, makeToolView, makeFenceCard };
