import { RULES, VERDICT_LABELS } from '../../src/shared/rules.mjs';

const PANEL = 'dsh-calibre-web.library';
const CHAT = 'calibre.library.conversation';
const LABEL = 'Calibre 书库';

const TONES = { delete: 'danger', fix: 'warning', review: 'info', ok: 'success' };
const VERDICTS = Object.fromEntries(Object.entries(VERDICT_LABELS).map(([v, label]) => [v, { label, tone: TONES[v] }]));
const shortLabels = { nonChinese: '语言不在允许范围', titleCleanup: '标题含无用描述' };
const RULE_LABEL = Object.fromEntries(RULES.map(({ id, label }) => [id, shortLabels[id] ?? label]));
const FILTER_LABELS = { '': '全部', problem: '有问题', ...VERDICT_LABELS };

export { VERDICTS, RULE_LABEL, FILTER_LABELS, PANEL, CHAT, LABEL };
