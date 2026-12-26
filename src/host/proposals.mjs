// Turn validated proposals into DSH action cards. Presentation never performs writes.
import { APPLY_ACTION, UPDATE_ACTION, DECISIONS_ACTION } from '../shared/protocol.mjs';
import { MAX_CARD_BOOKS } from '../application/apply-fixes.mjs';
import { stageChanges } from '../application/propose-changes.mjs';
import { stageDecisions } from '../application/decisions.mjs';

export const cardBlock = card => '```action-card\n' + JSON.stringify(card) + '\n```';

/**
 * The `action-card` block that lets the user confirm the proposed fixes. The
 * card lists exactly what will be written; applying it recomputes each fix and
 * skips any book whose proposal changed since.
 */
export function applyCard(libraryId, flagged) {
  const books = flagged.filter(book => book.proposedFix).slice(0, MAX_CARD_BOOKS)
    .map(book => ({ id: book.id, title: book.title, changes: book.proposedFix }));
  if (books.length === 0) return null;
  const card = {
    action: APPLY_ACTION,
    title: `应用 ${books.length} 本书的建议修正`,
    brief: '清理书名、去掉推广或来源站标签、清空网址形式的出版社、按书名补丛书和序号。点击后插件会重新核对每本书，只写入卡片里列出的修改。',
    details: { libraryId, books },
  };
  return {
    books: books.length,
    note: 'To let the user apply these fixes, end your final answer with this block copied exactly: do not rebuild or edit it, since an edited card can be refused. The chat shows only the first card of an answer, so one answer carries one card: when you also recommend deletions or other changes, put these fixes into that calibre_propose_decisions call as update items instead (changes with evidence rules) and end with its card only. The card writes nothing until the user clicks. Do not describe the fixes as applied, and do not repeat its rows as a table.',
    block: cardBlock(card),
  };
}

export async function proposeChanges({ summary, ...args }) {
  const result = await stageChanges(args);
  if (!result.details) return result;
  const { bookTitle: title, changes } = result.details;
  const card = {
    action: UPDATE_ACTION,
    title: `修改《${title}》的 ${changes.length} 项元数据`,
    brief: (typeof summary === 'string' && summary.trim() ? summary.trim().slice(0, 300) : '按证据整理的元数据修改。') + ' 勾选要应用的项，确认后才写入 Calibre。',
    details: result.details,
  };
  return { card, changes };
}

export async function proposeDecisions({ summary, ...args }) {
  const result = await stageDecisions(args);
  if (!result.details) return result;
  const { items } = result.details;
  const count = (d) => items.filter(i => i.decision === d).length;
  const parts = [['delete', '删除'], ['update', '修改'], ['keep', '保留']].filter(([d]) => count(d)).map(([d, label]) => `${label} ${count(d)}`);
  const card = {
    action: DECISIONS_ACTION,
    title: `${items.length} 本书的处置建议（${parts.join('，')}）`,
    brief: (typeof summary === 'string' && summary.trim().slice(0, 300) || '按审查结果给出的处置建议。') + ' 每本书可改成删除、修改或保留；确认后才执行，删除的书会移到 Calibre 回收站。',
    details: result.details,
  };
  return { card, items };
}
