import { LIBRARY } from '../src/shared/library.mjs';
import { RULES } from '../src/shared/rules.mjs';
import { h, useEffect, useMemo, useState, useSyncExternalStore, P } from './core/react.js';
import { VERDICTS, RULE_LABEL } from './core/labels.js';
import { api, statusText } from './core/api.js';
import { Button } from './core/components.js';
import { splitList } from './core/format.js';

const ENTRY = 'calibre-content-server';
const LISTS = [
  ['languages', '允许的语言', '语言代码，如 zho、chi、eng、jpn；书的语言命中任一项即视为允许'],
  ['spamKeywords', '推广关键词', '作者、出版社或标签含这些词时判为推广信息'],
  ['spamNames', '垃圾作者/出版社名', '不区分大小写'],
  ['badPublishers', '低质出版社', '出版社完全等于这些名称时判为低质'],
  ['sourceSiteTags', '来源站标签', '这些标签会被建议删除'],
  ['adultTags', '成人内容标签', '不区分大小写'],
  ['japanesePublishers', '日系出版社关键词', ''],
  ['japaneseAuthors', '日系作者', ''],
];

const RESET = Symbol('reset');
const DEFAULT_LEVEL = Object.fromEntries(RULES.map(({ id, level }) => [id, level]));

function validate(values) {
  const errors = {};
  if (values.baseUrl) {
    try {
      const url = new URL(values.baseUrl);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) errors.baseUrl = '只接受不带账号和查询参数的 http(s) 地址';
    } catch { errors.baseUrl = '地址格式不正确'; }
  }
  if (!LIBRARY.test(values.libraryId || '')) errors.libraryId = '书库编号只能包含字母、数字、下划线、点和短横线';
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(values.passwordRef || '')) errors.passwordRef = '凭据名只能包含字母、数字和下划线';
  return errors;
}


function SettingsPage({ configForms, credentials }) {
  const form = useMemo(() => configForms?.get(ENTRY), [configForms]);
  if (!form || !credentials) return h('div', { className: 'dcw-hint' }, '当前 DSH 没有提供插件设置服务。');
  return h(SettingsForm, { form, credentials });
}

function SettingsForm({ form, credentials }) {
  // Form methods read `this`; call them on the form.
  const snapshot = useSyncExternalStore(useMemo(() => (listener) => form.subscribe(listener), [form]), () => form.getSnapshot());
  const saved = snapshot.value ?? {};
  const [draft, setDraft] = useState({});
  const [password, setPassword] = useState('');
  const [state, setState] = useState({ saving: false, failed: false, message: '' });
  const [credential, setCredential] = useState(null);
  const [test, setTest] = useState(null);
  const savedRules = saved.rules ?? {};

  const get = (path) => path in draft ? (draft[path] === RESET ? undefined : draft[path]) : path.split('.').reduce((v, k) => v?.[k], saved);
  const stage = (path, value) => setDraft(d => ({ ...d, [path]: value }));
  const values = {
    baseUrl: get('baseUrl') ?? '', libraryId: get('libraryId') ?? 'library', username: get('username') ?? '',
    passwordRef: get('passwordRef') ?? 'CALIBRE_PASSWORD', allowWrites: get('allowWrites') === true,
    catalogLookup: get('catalogLookup') !== false, allowDeletes: get('allowDeletes') === true,
    allowPlainBasic: get('allowPlainBasic') === true,
  };
  const errors = validate(values);
  const invalid = Object.keys(errors).length > 0;
  const dirty = Object.keys(draft).length > 0 || password !== '';
  const writable = snapshot.writable !== false;

  useEffect(() => {
    let live = true;
    credentials.describe([values.passwordRef]).then(r => { if (live && r?.ok) setCredential(r.value?.[values.passwordRef] ?? null); }, () => {});
    return () => { live = false; };
  }, [values.passwordRef, state.saving]);

  async function save() {
    setState({ saving: true, failed: false, message: '' });
    try {
      const ops = [];
      // A rules reset clears the whole section before any later rule edit.
      const entries = Object.entries(draft).sort(([a], [b]) => (a === 'rules' ? -1 : b === 'rules' ? 1 : 0));
      for (const [path, value] of entries) {
        const segments = path.split('.');
        if (value === RESET) ops.push({ op: 'unset', path: segments });
        else if (path.startsWith('rules.') && path !== 'rules.levels' && typeof value === 'string') ops.push({ op: 'set', path: segments, value: splitList(value) });
        else ops.push({ op: 'set', path: segments, value });
      }
      if (ops.length && !await form.mutate(ops, snapshot.revision)) throw new Error('设置没有保存，可能已在别处修改，请重新打开本页');
      if (password) {
        const written = await credentials.set(values.passwordRef, password);
        if (written && written.ok === false) throw new Error('密码没有保存');
        setPassword('');
      }
      setDraft({});
      setState({ saving: false, failed: false, message: '已保存' });
    } catch (error) {
      setState({ saving: false, failed: true, message: error.message || '保存失败' });
    }
  }

  async function runTest() {
    setTest({ pending: true });
    try { setTest({ result: await api('libraries') }); } catch (error) { setTest({ error: statusText(error.code) || error.message }); }
  }

  const text = (path, label, { hint, placeholder, type = 'text', error } = {}) => h('div', { className: 'dcw-field' },
    h('label', { htmlFor: 'dcw-' + path }, label),
    h('input', { id: 'dcw-' + path, type, value: values[path] ?? '', placeholder, disabled: !writable,
      onChange: e => stage(path, e.target.value) }),
    error ? h('span', { className: 'dcw-hint dcw-error' }, error) : hint ? h('span', { className: 'dcw-hint' }, hint) : null);

  const libraries = test?.result?.libraries ? Object.entries(test.result.libraries) : [];
  const rulesReset = draft.rules === RESET;
  const currentLevels = 'rules.levels' in draft ? draft['rules.levels'] : rulesReset ? {} : (savedRules.levels ?? {});
  const setLevel = (id, value) => {
    const next = { ...currentLevels };
    if (value === DEFAULT_LEVEL[id]) delete next[id]; else next[id] = value;
    stage('rules.levels', next);
  };
  const listText = (key) => {
    const path = 'rules.' + key;
    if (path in draft) return draft[path];
    return rulesReset ? '' : (savedRules[key] ?? []).join('\n');
  };

  return h('div', { className: 'dcw-settings' },
    !writable ? h('div', { className: 'dcw-hint' }, '当前配置为只读，不能在这里修改。') : null,
    snapshot.status === 'unavailable' ? h('div', { className: 'dcw-hint' }, 'Host 没有提供 calibre-content-server 的配置，请确认插件已启用。') : null,
    h('section', { className: 'dcw-section' }, h('h3', null, '连接'),
      text('baseUrl', 'Calibre 地址', { placeholder: 'http://192.168.1.10:8080/', hint: 'Calibre 内容服务器的地址', error: errors.baseUrl }),
      text('username', '用户名', { hint: '匿名访问的服务器留空' }),
      P.SettingsSecretField
        ? h(P.SettingsSecretField, { id: 'dcw-password', label: '密码', hint: `保存在 DSH 凭据里（${values.passwordRef}），不写入配置文件。留空保持不变。`,
          text: password, disabled: !writable, onEdit: setPassword, configured: credential?.configured === true, stateLabel: credential?.configured ? '已设置' : '未设置' })
        : h('div', { className: 'dcw-field' }, h('label', { htmlFor: 'dcw-password' }, '密码'),
          h('input', { id: 'dcw-password', type: 'password', autoComplete: 'new-password', value: password, onChange: e => setPassword(e.target.value) })),
      h('div', { className: 'dcw-switchrow' },
        h('div', { className: 'dcw-main' }, h('span', null, '允许明文 HTTP 上的 Basic 登录'),
          h('span', { className: 'dcw-hint' }, '只在 Calibre 用 Basic 登录、地址又是 http:// 的远程服务器时才用到。密码会以可还原的形式经过网络，同一网络里的人可能截获；经过 Tailscale、WireGuard 等加密通道时风险较小。Calibre 默认在 HTTP 上使用 Digest，一般不需要打开。')),
        P.Switch ? h(P.Switch, { checked: values.allowPlainBasic, label: '允许明文 HTTP 上的 Basic 登录', disabled: !writable, onChange: next => stage('allowPlainBasic', next) })
          : h('input', { type: 'checkbox', checked: values.allowPlainBasic, onChange: e => stage('allowPlainBasic', e.target.checked) })),
      h('div', { className: 'dcw-field' }, h('label', { htmlFor: 'dcw-libraryId' }, '书库'),
        libraries.length
          ? h('select', { id: 'dcw-libraryId', value: values.libraryId, disabled: !writable, onChange: e => stage('libraryId', e.target.value) },
            ...libraries.map(([id, name]) => h('option', { key: id, value: id }, `${name}（${id}）`)))
          : h('input', { id: 'dcw-libraryId', value: values.libraryId, disabled: !writable, onChange: e => stage('libraryId', e.target.value) }),
        errors.libraryId ? h('span', { className: 'dcw-hint dcw-error' }, errors.libraryId) : h('span', { className: 'dcw-hint' }, '测试连接后可以从列表里选'),
      ),
      h('div', { className: 'dcw-footer' },
        h(Button, { onClick: runTest, disabled: test?.pending }, test?.pending ? '正在测试…' : '测试已保存的连接'),
        test?.result ? h('span', { className: 'dcw-secondary' }, `已连接 · ${libraries.length} 个书库 · ${test.result.status?.account === 'password' ? '账号登录' : '匿名访问'}`) : null,
        test?.error ? h('span', { className: 'dcw-error' }, test.error) : null)),
    h('section', { className: 'dcw-section' }, h('h3', null, '写回'),
      h('div', { className: 'dcw-switchrow' },
        h('div', { className: 'dcw-main' }, h('span', null, '允许写回 Calibre'),
          h('span', { className: 'dcw-hint' }, '开启后，审查结果里的待修正项会在回答末尾附一张确认卡片，点击后才写入，写入前会重新核对每本书。需要有写权限的账号；匿名访问时，calibre-server 需要用 --trusted-ips 放行 DSH 所在机器的 IP（同一台机器也可以用 --enable-local-write）。')),
        P.Switch ? h(P.Switch, { checked: values.allowWrites, label: '允许写回 Calibre', disabled: !writable, onChange: next => stage('allowWrites', next) })
          : h('input', { type: 'checkbox', checked: values.allowWrites, onChange: e => stage('allowWrites', e.target.checked) }))),
    h('section', { className: 'dcw-section' }, h('h3', null, '删除'),
      h('div', { className: 'dcw-switchrow' },
        h('div', { className: 'dcw-main' }, h('span', null, '允许删除书籍'),
          h('span', { className: 'dcw-hint' }, '开启后，你可以在书的详情页点「删除」，或在 AI 给出的处置卡片里勾选确认并执行，书会移到 Calibre 回收站（可在 Calibre 桌面版恢复，默认保留 14 天）。AI 自己不能删书。关闭时这两处的删除都无法执行。')),
        P.Switch ? h(P.Switch, { checked: values.allowDeletes, label: '允许删除书籍', disabled: !writable, onChange: next => stage('allowDeletes', next) })
          : h('input', { type: 'checkbox', checked: values.allowDeletes, onChange: e => stage('allowDeletes', e.target.checked) }))),
    h('section', { className: 'dcw-section' }, h('h3', null, '外部目录'),
      h('div', { className: 'dcw-switchrow' },
        h('div', { className: 'dcw-main' }, h('span', null, '允许查询豆瓣'),
          h('span', { className: 'dcw-hint' }, 'AI 补全元数据时可以按 ISBN 或书名、作者在豆瓣查找候选。查询会把这些信息发给 douban.com；关闭后只用书籍文件和书库里的信息。')),
        P.Switch ? h(P.Switch, { checked: values.catalogLookup, label: '允许查询豆瓣', disabled: !writable, onChange: next => stage('catalogLookup', next) })
          : h('input', { type: 'checkbox', checked: values.catalogLookup, onChange: e => stage('catalogLookup', e.target.checked) }))),
    h('section', { className: 'dcw-section' }, h('h3', null, '检查规则'),
      h('span', { className: 'dcw-hint' }, '默认与 CalibreMate 一致；最后三条（丛书、套装、期刊）是插件补充的规则。可以调整每条规则的处置等级或关闭它。'),
      h('div', { className: 'dcw-rules' }, ...RULES.flatMap(({ id, level: defaultLevel }) => [
        h('label', { key: id + 'l', htmlFor: 'dcw-rule-' + id }, RULE_LABEL[id]),
        h('select', { key: id + 's', id: 'dcw-rule-' + id, className: 'dcw-select', disabled: !writable, value: currentLevels[id] ?? defaultLevel, onChange: e => setLevel(id, e.target.value) },
          ...['delete', 'fix', 'review', 'off'].map(v => h('option', { key: v, value: v }, (v === 'off' ? '关闭' : VERDICTS[v].label) + (v === defaultLevel ? '（默认）' : '')))),
      ])),
      ...LISTS.map(([key, label, hint]) => h('div', { key, className: 'dcw-field' },
        h('label', { htmlFor: 'dcw-list-' + key }, label),
        h('textarea', { id: 'dcw-list-' + key, value: listText(key), disabled: !writable, onChange: e => stage('rules.' + key, e.target.value) }),
        h('span', { className: 'dcw-hint' }, (hint ? hint + '。' : '') + '每行一项，也可以用逗号分隔'))),
      h('div', { className: 'dcw-footer' },
        h(Button, { disabled: !writable, onClick: () => setDraft(d => ({ ...Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith('rules.'))), rules: RESET })) }, '恢复默认规则'),
        rulesReset ? h('span', { className: 'dcw-hint' }, '保存后所有规则和词表恢复为 CalibreMate 默认值') : null)),
    h('div', { className: 'dcw-footer' },
      h(Button, { primary: true, disabled: !dirty || invalid || state.saving || !writable, onClick: save }, state.saving ? '正在保存…' : '保存'),
      dirty ? h(Button, { disabled: state.saving, onClick: () => { setDraft({}); setPassword(''); } }, '放弃修改') : null,
      state.message ? h('span', { className: state.failed ? 'dcw-error' : 'dcw-secondary', role: 'status' }, state.message) : null));
}

export { SettingsPage };
