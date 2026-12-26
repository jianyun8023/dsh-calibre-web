import { useEffect, useState, useSyncExternalStore } from './react.js';
import { api } from './api.js';

const useStore = (store) => useSyncExternalStore(store.subscribe, store.getSnapshot);

/** Fetch an API path; `path` null skips the request. */
function useApi(path, { interval } = {}) {
  const [state, setState] = useState({ data: undefined, error: undefined, loading: path !== null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (path === null) { setState({ data: undefined, error: undefined, loading: false }); return undefined; }
    const abort = new AbortController();
    setState(s => ({ ...s, loading: true }));
    api(path, abort.signal).then(data => setState({ data, error: undefined, loading: false }),
      error => { if (!abort.signal.aborted) setState(s => ({ data: s.data, error, loading: false })); });
    let timer;
    // Poll slower while the page is hidden.
    if (interval) timer = setTimeout(() => setTick(t => t + 1), document.visibilityState === 'visible' ? interval : interval * 5);
    return () => { abort.abort(); clearTimeout(timer); };
  }, [path, tick, interval]);
  return { ...state, reload: () => setTick(t => t + 1) };
}

/** Width of an element, followed with a ResizeObserver. */
function useWidth(ref) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return width;
}

export { useApi, useStore, useWidth };
