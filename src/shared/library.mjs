export const LIBRARY = /^[\w.-]{1,80}$/;
export const CREDENTIAL_REF = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** A value as a Calibre exact-match search term: `"=value"`. */
export const quoteSearch = (value) => '"=' + String(value).replace(/["\\]/g, '\\$&') + '"';

/** Validate and normalize the configured Calibre base URL; null when unusable. */
export function parseBaseUrl(value) {
  let base;
  try { base = new URL(value); } catch { return null; }
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) return null;
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  if (!/^\/(?:[A-Za-z0-9_-]+\/)*$/.test(base.pathname)) return null;
  return base;
}
