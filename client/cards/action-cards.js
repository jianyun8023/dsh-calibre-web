import { LIBRARY } from '../../src/shared/library.mjs';
import { FIELD_LABELS } from '../../src/shared/protocol.mjs';
import { h, Fragment, useMemo, useState } from '../core/react.js';
import { Tag, Button, FixDiff, BookCover } from '../core/components.js';
import { library } from '../core/library-state.js';

const SKIP_REASONS = {
  missing: '书已不存在或无权读取', changed: '书在确认前已变化，未写入', failed: '写入失败',
  forbidden: 'Calibre 拒绝写入：账号没有写权限；匿名访问时需要用 --trusted-ips 放行 DSH 所在机器的 IP',
  unauthorized: 'Calibre 账号或密码不正确', missing_password: '没有保存 Calibre 密码',
};
const REFUSALS = {
  writes_disabled: '写回未开启。到 设置 → Calibre 书库 打开“允许写回 Calibre”后再试。',
  not_configured: 'Calibre 尚未配置。', 'read-only': '当前会话是只读模式，不能写入。',
  'access-denied': '只有书库所有者可以应用修正。', unavailable: '暂时无法执行，请稍后再试。',
  closing: 'DSH 正在关闭，请稍后再试。', 'not-live-root': '会话已不在运行，请重新打开会话后再试。',
};

const EVIDENCE_LABELS = { copyrightPage: '版权页', opf: 'EPUB 元数据', rules: '审查规则', current: '规范现有值' };
const evidenceLabel = (e) => EVIDENCE_LABELS[e] ?? (String(e).startsWith('catalog:') ? '豆瓣' : e);
const showValue = (v) => {
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) return '';
  if (Array.isArray(v)) return v.join('、');
  return String(v);
};
const FIELD_SKIPS = { changed: '确认前已被修改，未写入', missing: '书已不存在', forbidden: 'Calibre 拒绝写入', unauthorized: 'Calibre 账号或密码不正确', failed: '写入失败' };

function ProposalRow({ change, checked, disabled, onChange, status }) {
  const { field, evidence, reason } = change;
  const from = showValue(change.from);
  const to = showValue(change.to);
  const long = Math.max(from.length, to.length) > 80;
  const [expanded, setExpanded] = useState(false);
  const label = FIELD_LABELS[field] ?? field;
  const preview = value => !expanded && value.length > 80 ? value.slice(0, 80) + '…' : value;
  return h('div', { className: 'dcl-proposal-row', 'data-off': !checked || undefined },
    h('label', null,
      h('input', { type: 'checkbox', checked, disabled, onChange }),
      h('span', { className: 'dcl-proposal-main' },
        h('span', { className: 'dcl-proposal-head' }, h('strong', null, label),
          evidence ? h('span', { className: 'dcw-hint' }, evidenceLabel(evidence)) : null),
        status ? h('span', { className: 'dcw-muted' }, status) : null,
        from ? h('span', { className: 'dcl-change dcw-muted' }, h('span', null, '原值'), h('span', null, preview(from))) : null,
        h('span', { className: 'dcl-change' }, h('span', null, from ? '改为' : '新增'), h('span', null, preview(to) || '（清空）')),
        reason ? h('span', { className: 'dcw-hint' }, reason) : null)),
    long ? h('button', { type: 'button', className: 'dcw-link', 'aria-expanded': expanded,
      onClick: () => setExpanded(v => !v) }, expanded ? '收起' : '展开完整修改') : null);
}

function UpdateMetadataBody({ proposal, decision, summary, fallback, act }) {
  const raw = proposal.details;
  const shaped = raw && LIBRARY.test(raw.libraryId ?? '') && Number.isSafeInteger(raw.bookId) && Array.isArray(raw.changes) && raw.changes.length > 0
    && raw.changes.every(c => c && typeof c.field === 'string');
  const unique = shaped ? uniqueBy(raw.changes, c => c.field, c => canonicalJson(c.to)) : null;
  const problem = !shaped ? '缺少要修改的字段' : unique.conflict ? `字段“${FIELD_LABELS[unique.conflict] ?? unique.conflict}”出现了两次，值不一致` : '';
  const details = problem ? raw : { ...raw, changes: unique.list };
  const valid = !problem;
  const [picked, setPicked] = useState(() => new Set(valid ? details.changes.filter(c => c.selected !== false).map(c => c.field) : []));
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [local, setLocal] = useState(undefined);
  if (!valid) return h(CardProblem, { problem, fallback });
  const current = decision ?? local;
  const data = current?.data ?? {};
  const open = !current || current.phase === 'failed';
  async function run(verb) {
    setPending(true); setMessage('');
    try {
      const result = await act(verb, verb === 'apply' ? { fields: [...picked] } : undefined);
      if (!result) setMessage('暂时无法确认结果，请重新连接后查看卡片状态。');
      else if (result.status === 'refused') setMessage(REFUSALS[result.reason] || (result.reason === 'nothing_selected' ? '至少勾选一项。' : result.reason));
      else if (result.status === 'settled') { setLocal(result.decision); if (verb === 'apply') void library.reload(); }
    } finally { setPending(false); }
  }
  const fieldState = (field) => data.applied?.includes(field) ? '已写入' : data.unverified?.includes(field) ? '已写入，读回不一致'
    : FIELD_SKIPS[data.skipped?.find(s => s.field === field)?.reason] ?? null;
  return h('div', { className: 'dcw-card', style: { margin: 0 } },
    summary,
    h('div', { className: 'dcw-secondary' }, `《${details.bookTitle || details.bookId}》 · #${details.bookId}`),
    h('div', { className: 'dcl-proposal' }, ...details.changes.map(c => h(ProposalRow, {
      key: c.field, change: c, checked: picked.has(c.field), disabled: !open || pending,
      status: current && current.phase !== 'dismissed' ? fieldState(c.field) : null,
      onChange: () => setPicked(prev => { const next = new Set(prev); next.has(c.field) ? next.delete(c.field) : next.add(c.field); return next; }),
    }))),
    current?.phase === 'dismissed' ? h('div', { className: 'dcw-muted', role: 'status' }, '已忽略') : null,
    current && current.phase !== 'dismissed' ? h('div', { role: 'status', className: current.phase === 'failed' ? 'dcw-error' : 'dcw-secondary' },
      current.phase === 'applied' ? `已写入 ${(data.applied?.length ?? 0) + (data.unverified?.length ?? 0)} 项` :
        current.phase === 'partial' ? `已写入 ${(data.applied?.length ?? 0) + (data.unverified?.length ?? 0)} 项，${data.skipped?.length ?? 0} 项未写入` : '没有写入任何字段') : null,
    message ? h('div', { className: 'dcw-error', role: 'alert' }, message) : null,
    open ? h('div', { className: 'dcw-footer' },
      h(Button, { primary: true, disabled: pending || picked.size === 0, onClick: () => run('apply') }, pending ? '正在写入…' : current ? '重试' : `应用所选（${picked.size}）`),
      h(Button, { disabled: pending, onClick: () => run('dismiss') }, '暂不需要')) : null);
}

const DECISION_LABELS = { delete: '删除', update: '修改', keep: '保留' };
const DECISION_SKIPS = { changed: '确认前已被修改，未处理', missing: '书已不存在', last_in_group: '是这一组最后一本，已保留', still_present: '删除后仍在书库里',
  forbidden: 'Calibre 拒绝操作：账号没有权限；匿名访问时需要用 --trusted-ips 放行', unauthorized: 'Calibre 账号或密码不正确', failed: '操作失败' };
const DECISION_REFUSALS = { ...REFUSALS, deletes_disabled: '删除未开启。到 设置 → Calibre 书库 打开“允许删除书籍”后再试。',
  delete_not_confirmed: '请先勾选删除确认。', group_without_keeper: '同一组至少要保留一本。', no_fields_selected: '选了“修改”的书至少要勾选一项修改。',
  choices_required: '请先选择处置方式。', invalid_choice: '有书的处置方式无效。' };

function DecisionsBody({ proposal, decision, summary, fallback, act }) {
  const raw = proposal.details;
  const shaped = raw && LIBRARY.test(raw.libraryId ?? '') && Array.isArray(raw.items) && raw.items.length > 0
    && raw.items.every(i => Number.isSafeInteger(i?.id) && i.id > 0 && ['delete', 'update', 'keep'].includes(i.decision));
  const unique = shaped ? uniqueBy(raw.items, i => i.id, i => JSON.stringify([i.decision, i.group ?? null, i.changes ?? null])) : null;
  const problem = !shaped ? '有条目格式不对' : unique.conflict ? `同一本书（#${unique.conflict}）出现了两次，处置不一致` : unique.list.length > 50 ? '一张卡片最多 50 本书' : '';
  const details = problem ? raw : { ...raw, items: unique.list };
  const valid = !problem;
  const [choices, setChoices] = useState(() => valid ? Object.fromEntries(details.items.map(i => [i.id, i.decision])) : {});
  const [fields, setFields] = useState(() => valid ? Object.fromEntries(details.items.filter(i => i.changes).map(i => [i.id, i.changes.filter(c => c.selected !== false).map(c => c.field)])) : {});
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [local, setLocal] = useState(undefined);
  if (!valid) return h(CardProblem, { problem, fallback });
  const current = decision ?? local;
  const data = current?.data ?? {};
  const open = !current || current.phase === 'failed';
  // An update with no field ticked keeps the book instead of blocking the whole card.
  const effectiveOf = (i) => choices[i.id] === 'update' && !(fields[i.id]?.length) ? 'keep' : choices[i.id];
  const count = (d) => details.items.filter(i => effectiveOf(i) === d).length;
  const deletes = count('delete');
  const boxsetDeletes = details.items.filter(i => choices[i.id] === 'delete' && i.boxset).length;
  const groups = new Map();
  for (const i of details.items) if (i.group) groups.set(i.group, [...(groups.get(i.group) ?? []), i.id]);
  const emptied = [...groups.entries()].filter(([, ids]) => ids.every(id => choices[id] === 'delete')).map(([g]) => g);
  const setChoice = (id, value) => { setChoices(c => ({ ...c, [id]: value })); setConfirmed(false); };
  const toggleField = (id, field) => setFields(f => { const list = f[id] ?? []; return { ...f, [id]: list.includes(field) ? list.filter(x => x !== field) : [...list, field] }; });
  async function run(verb) {
    setPending(true); setMessage('');
    try {
      const payload = verb === 'apply' ? { choices: effective, fields, confirmDelete: confirmed } : undefined;
      const result = await act(verb, payload);
      if (!result) setMessage('暂时无法确认结果，请重新连接后查看卡片状态。');
      else if (result.status === 'refused') setMessage(DECISION_REFUSALS[result.reason] || result.reason);
      else if (result.status === 'settled') { setLocal(result.decision); if (verb === 'apply') void library.reload(); }
    } finally { setPending(false); }
  }
  const outcomeOf = (id) => {
    if (!current || current.phase === 'dismissed') return null;
    if (data.deleted?.includes(id)) return '已移到回收站';
    const up = data.updated?.find(u => u.id === id);
    if (up) return `已修改 ${up.fields.map(f => FIELD_LABELS[f] ?? f).join('、')}`;
    if (data.kept?.includes(id)) return '已保留';
    const skip = data.skipped?.find(x => x.id === id);
    return skip ? DECISION_SKIPS[skip.reason] ?? skip.reason : null;
  };
  const untickedUpdates = details.items.filter(i => choices[i.id] === 'update' && !(fields[i.id]?.length));
  const effective = Object.fromEntries(details.items.map(i => [i.id, effectiveOf(i)]));
  const blocked = pending || emptied.length > 0 || (deletes > 0 && !confirmed);
  const acting = details.items.filter(i => effective[i.id] !== 'keep').length;
  let lastGroup = null;
  return h('div', { className: 'dcw-card', style: { margin: 0 } },
    summary,
    h('div', { className: 'dcl-decisions' }, ...details.items.map(item => {
      const groupHead = item.group && item.group !== lastGroup ? h('div', { key: 'g' + item.group, className: 'dcl-decision-group' }, `重复组 ${item.group}`) : null;
      lastGroup = item.group ?? null;
      const choice = choices[item.id];
      const outcome = outcomeOf(item.id);
      return h(Fragment, { key: item.id }, groupHead,
        h('div', { className: 'dcl-decision' },
          h(BookCover, { libraryId: details.libraryId, book: { id: item.id, title: item.title }, display: 44 }),
          h('div', { className: 'dcl-decision-main' },
            h('div', { className: 'dcl-decision-book' },
              h('button', { type: 'button', className: 'dcl-link-strong', onClick: () => library.navigate('detail', item.id) }, item.title || `#${item.id}`),
              h('span', { className: 'dcl-proposal-head dcw-muted' },
                [`#${item.id}`, item.formats?.join(' ')].filter(Boolean).join(' · '),
                item.boxset ? h(Tag, { tone: 'warning' }, '套装') : null),
              item.authors?.length ? h('span', { className: 'dcw-muted' }, item.authors.join('、')) : null),
            h('span', null, h(Tag, { tone: item.decision === 'delete' ? 'danger' : item.decision === 'update' ? 'warning' : 'success' }, `AI 建议：${DECISION_LABELS[item.decision]}`), ' ', item.reason),
            choice === 'update' && item.changes ? h('div', { className: 'dcl-proposal' }, ...item.changes.map(c => h(ProposalRow, {
              key: c.field, change: c, checked: (fields[item.id] ?? []).includes(c.field), disabled: !open || pending,
              onChange: () => toggleField(item.id, c.field),
            }))) : null,
            outcome ? h('span', { className: 'dcw-secondary', role: 'status' }, outcome) : null),
          h('div', { className: 'dcl-choice', role: 'radiogroup', 'aria-label': `《${item.title}》的处置` }, ...DECISIONS_ORDER.filter(d => d !== 'update' || item.changes?.length).map(d =>
            h('button', { key: d, type: 'button', role: 'radio', 'aria-checked': choice === d, 'data-d': d, disabled: !open || pending, onClick: () => setChoice(item.id, d) }, DECISION_LABELS[d])))));
    })),
    emptied.length ? h('div', { className: 'dcw-error' }, `重复组 ${emptied.join('、')} 至少要保留一本。`) : null,
    open && untickedUpdates.length ? h('div', { className: 'dcw-hint' },
      `${untickedUpdates.map(i => `《${i.title || '#' + i.id}》`).join('、')}选了“修改”但没有勾选任何字段，执行时按“保留”处理。`) : null,
    open && deletes > 0 ? h('label', { className: 'dcl-confirm' },
      h('input', { type: 'checkbox', checked: confirmed, disabled: pending, onChange: e => setConfirmed(e.target.checked) }),
      h('span', null, `我确认把这 ${deletes} 本书移到 Calibre 回收站`, boxsetDeletes ? `（其中 ${boxsetDeletes} 本是套装书）` : '',
        h('span', { className: 'dcw-hint', style: { display: 'block' } }, '可在 Calibre 桌面版的回收站里恢复；Calibre 默认保留 14 天。'))) : null,
    current?.phase === 'dismissed' ? h('div', { className: 'dcw-muted', role: 'status' }, '已忽略') : null,
    current && current.phase !== 'dismissed' ? h('div', { role: 'status', className: current.phase === 'failed' ? 'dcw-error' : 'dcw-secondary' },
      [data.deleted?.length ? `已删除 ${data.deleted.length} 本` : null, data.updated?.length ? `已修改 ${data.updated.length} 本` : null,
        data.kept?.length ? `保留 ${data.kept.length} 本` : null, data.skipped?.length ? `${data.skipped.length} 本未处理` : null].filter(Boolean).join('，') || '没有执行任何操作') : null,
    message ? h('div', { className: 'dcw-error', role: 'alert' }, message) : null,
    open ? h('div', { className: 'dcw-footer' },
      h(Button, { primary: true, disabled: blocked, onClick: () => run('apply') }, pending ? '正在执行…'
        : acting === 0 ? '全部保留' : `执行（${[['delete', '删除'], ['update', '修改'], ['keep', '保留']].filter(([d]) => count(d)).map(([d, l]) => `${l} ${count(d)}`).join('，')}）`),
      h(Button, { disabled: pending, onClick: () => run('dismiss') }, '暂不处理')) : null);
}
const DECISIONS_ORDER = ['delete', 'update', 'keep'];

// The Host refuses every action on a card whose details fail its checks, so the
// bodies run the same structural checks first and say what is wrong.
const canonicalJson = (v) => JSON.stringify(v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().map(k => [k, v[k]]) : v ?? null);
/** Drop repeats that say the same thing; `{ conflict: id }` when a repeat disagrees. */
function uniqueBy(list, idOf, keyOf) {
  const seen = new Map();
  const out = [];
  for (const item of list) {
    const id = idOf(item), key = keyOf(item);
    if (seen.has(id)) { if (seen.get(id) !== key) return { conflict: id }; continue; }
    seen.set(id, key);
    out.push(item);
  }
  return { list: out };
}
function CardProblem({ problem, fallback }) {
  return h(Fragment, null, fallback,
    h('div', { className: 'dcw-error', role: 'alert', style: { marginTop: '8px', fontSize: '13px' } }, `这张卡片的内容有误：${problem}，无法执行。请让 AI 重新生成卡片。`));
}

function parseCardDetails(details) {
  if (!details || !LIBRARY.test(details.libraryId ?? '') || !Array.isArray(details.books) || !details.books.length) return { problem: '缺少书目' };
  if (!details.books.every(b => Number.isSafeInteger(b?.id) && b.id > 0 && b.changes && typeof b.changes === 'object' && !Array.isArray(b.changes) && Object.keys(b.changes).length)) {
    return { problem: '有条目格式不对' };
  }
  const r = uniqueBy(details.books, b => b.id, b => canonicalJson(b.changes));
  if (r.conflict) return { problem: `同一本书（#${r.conflict}）出现了两次，修改内容不一致` };
  if (r.list.length > 30) return { problem: '一张卡片最多 30 本书' };
  return { libraryId: details.libraryId, books: r.list };
}

function ApplyFixesBody({ proposal, decision, summary, fallback, act }) {
  const details = useMemo(() => parseCardDetails(proposal.details), [proposal.details]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [local, setLocal] = useState(undefined);
  const current = decision ?? local;
  if (details.problem) return h(CardProblem, { problem: details.problem, fallback });
  async function run(verb) {
    setPending(true); setMessage('');
    try {
      const result = await act(verb);
      if (!result) setMessage('暂时无法确认结果，请重新连接后查看卡片状态。');
      else if (result.status === 'refused') setMessage(REFUSALS[result.reason] || result.reason);
      else if (result.status === 'settled') {
        setLocal(result.decision);
        if (verb === 'apply') void library.reload();
      }
    } finally { setPending(false); }
  }
  const data = current?.data ?? {};
  const skipped = data.skipped ?? [];
  const byId = new Map(details.books.map(book => [book.id, book]));
  const done = current && current.phase !== 'dismissed';
  return h('div', { className: 'dcw-card', style: { margin: 0 } },
    summary,
    h('div', { className: 'dcw-list', style: { margin: 0 } }, ...details.books.map(book => h('div', { key: book.id, className: 'dcw-main', style: { padding: '4px 0' } },
      h('strong', null, `#${book.id} ${book.title || ''}`), h(FixDiff, { book: { title: book.title }, changes: book.changes })))),
    current?.phase === 'dismissed' ? h('div', { className: 'dcw-muted', role: 'status' }, '已忽略') : null,
    done ? h('div', { role: 'status', className: current.phase === 'failed' ? 'dcw-error' : 'dcw-secondary' },
      current.phase === 'applied' ? `已写入 ${(data.applied?.length ?? 0) + (data.unverified?.length ?? 0)} 本书` :
        current.phase === 'partial' ? `已写入 ${(data.applied?.length ?? 0) + (data.unverified?.length ?? 0)} 本，${skipped.length} 本未写入` : '没有写入任何书') : null,
    done && data.unverified?.length ? h('div', { className: 'dcw-hint' }, `${data.unverified.length} 本写入后读回的值与卡片不一致，请在书库里核对。`) : null,
    done && skipped.length ? h('ul', { className: 'dcw-issues' }, ...skipped.slice(0, 10).map(s => h('li', { key: s.id },
      h('span', null, `#${s.id} ${byId.get(s.id)?.title ?? ''}`), h('span', { className: 'dcw-muted' }, SKIP_REASONS[s.reason] || s.reason)))) : null,
    message ? h('div', { className: 'dcw-error', role: 'alert' }, message) : null,
    !current || current.phase === 'failed' ? h('div', { className: 'dcw-footer' },
      h(Button, { primary: true, disabled: pending, onClick: () => run('apply') }, pending ? '正在写入…' : current ? '重试' : `应用 ${details.books.length} 项修正`),
      h(Button, { disabled: pending, onClick: () => run('dismiss') }, '暂不需要')) : null);
}

export { UpdateMetadataBody, DecisionsBody, ApplyFixesBody };
