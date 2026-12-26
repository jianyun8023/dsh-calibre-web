import { RULES } from '../../src/shared/rules.mjs';

const PANEL = 'dsh-calibre-web.library';
const CHAT = 'calibre.library.conversation';
const LABEL = 'Calibre 书库';

const VERDICTS = {
  delete: { label: '待删除', tone: 'danger' },
  fix: { label: '待修正', tone: 'warning' },
  review: { label: '待复核', tone: 'info' },
  ok: { label: '合格', tone: 'success' },
};
const shortLabels = { nonChinese: '语言不在允许范围', titleCleanup: '标题含无用描述' };
const RULE_LABEL = Object.fromEntries(RULES.map(({ id, label }) => [id, shortLabels[id] ?? label]));
const FILTER_LABELS = { '': '全部', problem: '有问题', delete: '待删除', fix: '待修正', review: '待复核', ok: '合格' };

export { VERDICTS, RULE_LABEL, FILTER_LABELS, PANEL, CHAT, LABEL };
