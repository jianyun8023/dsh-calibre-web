import { api, post, statusText } from './api.js';
import { createStore, stored, store } from './store.js';

/** Library view shared by every mounted panel: polls the Host view and loads the page it names. */
function createLibrary() {
  const s = createStore({ view: null, page: null, error: null, loading: false, busy: false, notice: '' });
  let loadedVersion = -1, timer, mounted = 0, inflight = null;
  async function load() {
    if (inflight) await inflight.catch(() => {});
    s.set({ loading: true });
    inflight = api('page').then(page => {
      loadedVersion = page.view.version;
      s.set({ page, view: page.view, error: null, loading: false });
    }, error => { s.set({ error, loading: false }); throw error; }).finally(() => { inflight = null; });
    return inflight.catch(() => {});
  }
  async function poll() {
    try {
      const r = await api('view');
      if (!r.configured) { s.set({ view: r.view, error: { code: 'not_configured' } }); loadedVersion = -1; return; }
      if (r.view.version !== loadedVersion || s.getSnapshot().error) await load();
    } catch (error) { s.set({ error }); }
  }
  function tick() {
    clearTimeout(timer);
    void poll().finally(() => {
      if (mounted) timer = setTimeout(tick, document.visibilityState === 'visible' ? 2000 : 10000);
    });
  }
  return {
    store: s,
    mount() {
      mounted++;
      if (mounted === 1) tick();
      return () => { mounted--; if (!mounted) clearTimeout(timer); };
    },
    reload: () => { loadedVersion = -1; return load(); },
    notice(text, tone = 'error') {
      s.set({ notice: text, noticeTone: tone });
      if (text && tone === 'info') setTimeout(() => { if (s.getSnapshot().notice === text) s.set({ notice: "" }); }, 6000);
    },
    async navigate(action, value, libraryId) {
      const quiet = action === 'select';
      if (!quiet) s.set({ busy: true, notice: '' });
      try {
        const r = await post('navigate', { action, ...(value !== undefined ? { value: String(value) } : {}), ...(libraryId ? { libraryId } : {}) });
        if (r.status !== 'ok') s.set({ notice: statusText(r.status) });
        else if (quiet) {
          // A selection change keeps the page; only the view moves on.
          loadedVersion = r.view.version;
          const page = s.getSnapshot().page;
          s.set({ view: r.view, ...(page ? { page: { ...page, view: r.view } } : {}) });
        } else { s.set({ view: r.view }); await load(); }
        return r;
      } catch (error) {
        s.set({ notice: statusText(error.code) || error.message });
        return { status: error.code };
      } finally { if (!quiet) s.set({ busy: false }); }
    },
  };
}
const library = createLibrary();
// `sidebar` is the remembered wide-layout choice; `drawer` is the narrow overlay, which always starts closed.
const ui = createStore({ mode: stored('mode', 'grid'), sidebar: stored('sidebar', null), drawer: false });
const setUi = (patch) => { ui.set(patch); for (const [k, v] of Object.entries(patch)) store(k, v); };

export { library, ui, setUi };
