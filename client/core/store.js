function createStore(initial) {
  let value = initial;
  const listeners = new Set();
  return {
    getSnapshot: () => value,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    set(update) { value = { ...value, ...(typeof update === 'function' ? update(value) : update) }; for (const l of [...listeners]) l(); },
  };
}
const stored = (key, fallback) => { try { const v = localStorage.getItem('dsh-calibre-web.' + key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } };
const store = (key, value) => { try { localStorage.setItem('dsh-calibre-web.' + key, JSON.stringify(value)); } catch { /* private mode */ } };

export { store, createStore, stored };
