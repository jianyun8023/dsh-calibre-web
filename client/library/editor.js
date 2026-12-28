import { h, Fragment, useEffect, useMemo, useRef, useState } from '../core/react.js';
import { submit, statusText } from '../core/api.js';
import { Button, Chevron } from '../core/components.js';
import { realDate, splitList } from '../core/format.js';
import { library } from '../core/library-state.js';

const splitAuthors = (text) => text.split('&').map(s => s.trim()).filter(Boolean);

function formValues(book) {
  return {
    title: book.title ?? '', authors: (book.authors ?? []).join(' & '), tags: (book.tags ?? []).join(', '),
    series: book.series ?? '', series_index: book.seriesIndex ? String(book.seriesIndex) : '',
    publisher: book.publisher ?? '', pubdate: realDate(book.pubdate) ? book.pubdate : '',
    rating: String(Math.round(Number(book.rating) || 0)), languages: (book.languages ?? []).join(', '),
    identifiers: Object.entries(book.identifiers ?? {}).map(([k, v]) => `${k}:${v}`).join('\n'),
    comments: book.comments ?? '',
    ...Object.fromEntries((book.custom ?? []).filter(c => c.editable).map(c => [c.key,
      c.value === null ? '' : Array.isArray(c.value) ? c.value.join(', ') : c.datatype === 'rating' ? String(Math.round(c.value / 2))
        : c.datatype === 'datetime' ? String(c.value).slice(0, 10) : c.datatype === 'bool' ? String(c.value) : String(c.value)])),
  };
}

/** Fields whose form value changed, converted to the edit API's values; or `{ key, error }`. */
function changedFields(book, initial, values) {
  const changes = {};
  for (const [key, value] of Object.entries(values)) {
    if (value === initial[key]) continue;
    switch (key) {
      case 'title': changes.title = value.trim(); if (!changes.title) return { key, error: '书名不能为空' }; break;
      case 'authors': changes.authors = splitAuthors(value); if (!changes.authors.length) return { key, error: '至少要有一位作者' }; break;
      case 'tags': changes.tags = splitList(value); break;
      case 'series': changes.series = value.trim(); break;
      case 'series_index': { const n = value.trim() === '' ? 1 : Number(value); if (!Number.isFinite(n) || n < 0) return { key, error: '丛书序号要是数字' }; changes.series_index = n; break; }
      case 'publisher': changes.publisher = value.trim(); break;
      case 'pubdate': changes.pubdate = value || null; break;
      case 'rating': changes.rating = Number(value) || 0; break;
      case 'languages': { const codes = splitList(value).map(c => c.toLowerCase()); if (!codes.every(c => /^[a-z]{2,3}$/.test(c))) return { key, error: '语言请填语言代码，如 zho、eng' }; changes.languages = codes; break; }
      case 'identifiers': {
        const entries = value.split('\n').map(l => l.trim()).filter(Boolean).map(line => { const i = line.indexOf(':'); return i > 0 ? [line.slice(0, i).trim(), line.slice(i + 1).trim()] : null; });
        if (entries.some(e => !e || !/^[a-z0-9_.-]{1,40}$/i.test(e[0]) || !e[1])) return { key, error: '标识符每行写成 类型:值，如 isbn:9787536692930' };
        changes.identifiers = Object.fromEntries(entries);
        break;
      }
      case 'comments': changes.comments = value; break;
      default: {
        const column = book.custom?.find(c => c.key === key);
        if (!column) break;
        if (value.trim() === '') { changes[key] = null; break; }
        if (column.multiple) changes[key] = splitList(value);
        else if (column.datatype === 'int') { const n = Number(value); if (!Number.isSafeInteger(n)) return { key, error: `${column.name}要是整数` }; changes[key] = n; }
        else if (column.datatype === 'float') { const n = Number(value); if (!Number.isFinite(n)) return { key, error: `${column.name}要是数字` }; changes[key] = n; }
        else if (column.datatype === 'bool') changes[key] = value === 'true';
        else if (column.datatype === 'rating') changes[key] = Number(value) || 0;
        else changes[key] = value;
      }
    }
  }
  return { changes };
}

const EDIT_ERRORS = {
  writes_disabled: '写回未开启，到 设置 → Calibre 书库 打开“允许写回 Calibre”。', forbidden: 'Calibre 拒绝写入：账号没有写权限；匿名访问时需要用 --trusted-ips 放行 DSH 所在机器的 IP。',
  book_not_found: '这本书已不存在。', field_not_editable: '有字段不能编辑。', invalid_value: '有字段的值不合法。', no_changes: '没有修改。',
};

function EditField({ id, label, hint, error, children }) {
  return h('div', { className: 'dcw-field' }, h('label', { htmlFor: id }, label),
    children, error || hint ? h('span', { id: id + '-hint', className: error ? 'dcw-hint dcw-error' : 'dcw-hint' }, error || hint) : null);
}

function EditBook({ book, page, onDone }) {
  const [base, setBase] = useState(book);
  const initial = useMemo(() => formValues(base), [base]);
  const [values, setValues] = useState(initial);
  const [state, setState] = useState({ saving: false, error: '', conflict: null });
  const form = useRef(null);
  useEffect(() => { form.current?.closest('.dcl-scroll')?.scrollTo(0, 0); }, []);
  const set = (key) => (event) => { const v = event.target.value; setValues(vs => ({ ...vs, [key]: v })); };
  const diff = changedFields(base, initial, values);
  const dirty = !diff.error && Object.keys(diff.changes).length > 0;
  async function save(lastModified = base.lastModified) {
    if (diff.error) { setState(s => ({ ...s, error: diff.error })); return; }
    setState({ saving: true, error: '', conflict: null });
    try {
      const { ok, body } = await submit('edit', { libraryId: page.view.libraryId, bookId: base.id, lastModified, changes: diff.changes });
      if (ok) { await library.reload(); onDone(); return; }
      if (body.status === 'conflict') { setState({ saving: false, error: '', conflict: body.book }); return; }
      const field = body.field ? `（${body.field}）` : '';
      setState({ saving: false, error: (EDIT_ERRORS[body.error] || statusText(body.error) || '保存失败') + field, conflict: null });
    } catch { setState({ saving: false, error: '保存失败，请检查连接后重试', conflict: null }); }
  }
  const text = (key, label, opts = {}) => {
    const id = 'dce-' + key;
    const error = diff.key === key ? diff.error : null;
    return h(EditField, { id, label, hint: opts.hint, error },
      h(opts.multiline ? 'textarea' : 'input', { id, 'aria-invalid': !!error, 'aria-describedby': error || opts.hint ? id + '-hint' : undefined,
        value: values[key] ?? '', onChange: set(key), disabled: state.saving,
        ...(opts.type ? { type: opts.type } : {}), ...(opts.rows ? { rows: opts.rows } : {}), ...(opts.placeholder ? { placeholder: opts.placeholder } : {}) }));
  };
  const ratingSelect = (key, label) => {
    const current = Number(values[key]) || 0;
    const pick = (n) => setValues(vs => ({ ...vs, [key]: String(n) }));
    return h('div', { className: 'dcw-field' }, h('span', { className: 'dcw-field-label', id: 'dce-' + key }, label),
      h('div', { className: 'dcl-rating', role: 'radiogroup', 'aria-labelledby': 'dce-' + key },
        ...[1, 2, 3, 4, 5].map(n => h('button', { key: n, type: 'button', role: 'radio', 'aria-checked': current === n, 'aria-label': `${n} 星`,
          'data-on': n <= current || undefined, disabled: state.saving, onClick: () => pick(current === n ? 0 : n) }, n <= current ? '★' : '☆')),
        current ? h('button', { type: 'button', className: 'dcl-rating-clear', disabled: state.saving, onClick: () => pick(0) }, '清除') : h('span', { className: 'dcw-hint', style: { marginInlineStart: '8px' } }, '无评分')));
  };
  const custom = (base.custom ?? []).filter(c => c.editable);
  return h('form', { ref: form, className: 'dcl-detail dcl-edit', onSubmit: e => { e.preventDefault(); void save(); } },
    h('div', { className: 'dcl-detail-nav' },
      h(Button, { ghost: true, size: 'sm', disabled: state.saving, icon: h(Chevron, { dir: 'Left', size: 14 }), onClick: onDone }, '返回'),
      h('span', { className: 'dcw-muted' }, `编辑元数据 · #${base.id}`)),
    h('h2', null, base.title || '未命名书籍'),
    state.conflict ? h('div', { className: 'dcl-banner', role: 'alert' },
      h('span', null, '这本书在你编辑时被修改过。'),
      h(Button, { onClick: () => { setBase(state.conflict); setValues(formValues(state.conflict)); setState({ saving: false, error: '', conflict: null }); } }, '载入最新内容（放弃我的修改）'),
      h(Button, { onClick: () => { const latest = state.conflict; setBase(latest); void save(latest.lastModified); } }, '用我的修改覆盖')) : null,
    h('section', { className: 'dcl-edit-grid', 'aria-label': '书目信息' },
      text('title', '书名'),
      text('authors', '作者', { hint: '多位作者用 & 分隔' }),
      text('series', '丛书'),
      text('series_index', '丛书序号', { type: 'number' }),
      text('publisher', '出版方'),
      text('pubdate', '出版日期', { type: 'date' }),
      ratingSelect('rating', '评分'),
      text('languages', '语言', { hint: '语言代码用逗号分隔，如 zho, eng' })),
    h('section', { className: 'dcl-edit-grid' },
      h('h3', null, '分类与标识'),
      text('tags', '标签', { hint: '用逗号分隔' }),
      text('identifiers', '标识符', { multiline: true, rows: 3, hint: '每行一个，如 isbn:9787536692930 或 douban:2567698' })),
    custom.length ? h('section', { className: 'dcl-edit-grid' },
      h('h3', null, '自定义字段'),
      ...custom.map(c => c.datatype === 'bool'
        ? h(EditField, { key: c.key, id: 'dce-' + c.key, label: c.name }, h('select', { id: 'dce-' + c.key, value: values[c.key], onChange: set(c.key), disabled: state.saving },
          h('option', { value: '' }, '未设置'), h('option', { value: 'true' }, '是'), h('option', { value: 'false' }, '否')))
        : c.datatype === 'enumeration'
          ? h(EditField, { key: c.key, id: 'dce-' + c.key, label: c.name }, h('select', { id: 'dce-' + c.key, value: values[c.key], onChange: set(c.key), disabled: state.saving },
            h('option', { value: '' }, '未设置'), ...(c.enumValues ?? []).map(v => h('option', { key: v, value: v }, v))))
          : c.datatype === 'rating' ? h(Fragment, { key: c.key }, ratingSelect(c.key, c.name))
            : h(Fragment, { key: c.key }, text(c.key, c.name, {
              type: c.datatype === 'int' || c.datatype === 'float' ? 'number' : c.datatype === 'datetime' ? 'date' : undefined,
              multiline: c.datatype === 'comments', hint: c.multiple ? '多个值用逗号分隔' : undefined })))) : null,
    text('comments', '简介', { multiline: true, rows: 8, hint: base.commentsHtml ? '原简介含格式，保存后只保留段落和换行。' : '空行分段。' }),
    state.error ? h('div', { className: 'dcw-error', role: 'alert' }, state.error) : null,
    h('div', { className: 'dcl-edit-footer' },
      h(Button, { primary: true, type: 'submit', disabled: !dirty || state.saving }, state.saving ? '正在保存…' : '保存'),
      h(Button, { disabled: state.saving, onClick: onDone }, '取消'),
      h('span', { className: diff.error ? 'dcw-hint dcw-error' : 'dcw-hint', role: 'status' },
        diff.error
          ? h('button', { type: 'button', className: 'dcw-link', onClick: () => form.current.elements.namedItem('dce-' + diff.key)?.focus() }, diff.error)
          : dirty ? `将修改 ${Object.keys(diff.changes).length} 个字段` : '')));
}

export { EditBook };
