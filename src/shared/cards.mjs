// Shape limits and labels of the confirmation cards, shared by the Host that
// validates them and the browser that renders them.
export const DECISIONS = ['delete', 'update', 'keep'];
export const DECISION_LABELS = { delete: '删除', update: '修改', keep: '保留' };
export const MAX_CARD_BOOKS = 30;
export const MAX_DECISION_ITEMS = 50;

/** JSON with object keys sorted, so equal values compare equal. */
export const canonicalJson = (v) => JSON.stringify(v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().map(k => [k, v[k]]) : v ?? null);

/**
 * Drop repeated rows that say the same thing (models sometimes repeat a row
 * when copying a card); `{ conflict: id }` when a repeat disagrees.
 */
export function uniqueBy(list, idOf, keyOf) {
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
