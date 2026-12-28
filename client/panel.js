import { h, Fragment, useEffect, useRef, useState, useSyncExternalStore } from './core/react.js';
import { PANEL, CHAT, LABEL } from './core/labels.js';
import { api, post, statusText } from './core/api.js';
import { createStore } from './core/store.js';
import { useStore, useWidth } from './core/hooks.js';
import { svg, LibraryIcon, ReloadIcon, Icon, Chevron } from './core/components.js';
import { library } from './core/library-state.js';
import { LibraryMain, QualitySummary } from './library/library.js';

// The embedded conversation registers its input here so the library can draft prompts.
const composer = { actions: null };
function askAI(text) {
  const actions = composer.actions;
  if (!actions) return '书库对话还没准备好，请先选择或新建一个会话';
  try {
    const span = actions.captureInsertion();
    if (actions.insertText(text, span) === false) return '书库对话正在发送或不可编辑，请稍后再试';
    requestAnimationFrame(() => document.querySelector('.dsh-calibre-chat [contenteditable="true"]')?.focus());
    return '';
  } catch { return '无法写入书库对话'; }
}

function registerPanel(ctx) {
  // The panel's own Session, in the plugin's "Calibre 书库" Workspace, so audits never
  // run inside an unrelated project Session or write into its directory.
  const subscribeSessions = (listener) => ctx.sessions.list.subscribe(listener);
  const sessionList = () => ctx.sessions.list.getSnapshot();
  const archived = () => ctx.get('workspaces')?.list?.getSnapshot?.()?.archivedSessionIds ?? [];
  const usable = (info, id) => {
    const row = id ? sessionList().byId?.[id] : undefined;
    return Boolean(row) && (!row.cwd || row.cwd === info.path) && !archived().includes(id);
  };
  async function createLibrarySession(info, reuse) {
    // Naming the saved Session lets DSH reuse it while it is still blank.
    const id = await ctx.sessions.create({ ...(info.workspaceId ? { workspaceId: info.workspaceId } : { cwd: info.path }), ...(reuse ? { sessionId: reuse } : {}) });
    await post('session', { sessionId: id });
    return id;
  }
  const libSession = createStore({ sessionId: null, info: null, status: 'idle', error: '' });
  let resolving = null;
  function resolveLibrarySession({ fresh = false } = {}) {
    if (resolving && !fresh) return resolving;
    libSession.set({ status: 'loading', error: '' });
    resolving = (async () => {
      const info = await api('session');
      let id = fresh ? null : info.sessionId;
      if (id && !usable(info, id)) {
        // The list may still be loading; give it a moment before giving the Session up.
        for (let i = 0; i < 10 && !sessionList().byId?.[id]; i++) await new Promise(r => setTimeout(r, 300));
        if (!usable(info, id)) id = null;
      }
      if (!id) id = await createLibrarySession(info, fresh ? null : info.sessionId);
      libSession.set({ sessionId: id, info, status: 'ready' });
      return id;
    })().catch((error) => {
      libSession.set({ status: 'error', error: statusText(error.code) || error.message || '无法创建书库会话' });
      resolving = null;
      return null;
    });
    return resolving;
  }

  function useRetainedSession(sessionId) {
    const [reference, setReference] = useState();
    useEffect(() => {
      if (sessionId === undefined) return undefined;
      const retained = ctx.sessions.retain(sessionId, { source: 'calibreLibrary', facets: { conversation: true } });
      setReference(retained);
      return () => retained.release();
    }, [sessionId]);
    return reference?.sessionId === sessionId ? reference : undefined;
  }

  // A Workspace picked in an embedded blank Session opens it as the main
  // Session, which returns to the Conversation; come back to the library.
  const chatInjected = {
    openWorkspace: (workspaceId, adopt) => ctx.uiWorkspace.openWorkspace(workspaceId, adopt).then(() => {
      if (ctx.layout.panelInfo.getSnapshot().activePanelId === null) ctx.layout.selectPanel(PANEL);
    }),
  };

  function ChatView(props) {
    return props.renderSlot('conversation.session', { view: 'chat' });
  }

  function LibraryConversation({ sessionId, useSession, useConversation, useSessions, renderFactorySlot, openWorkspace, inputActions }) {
    const session = useSession(value => value);
    // The library drafts prompts ("审查所选") into this conversation's composer.
    useEffect(() => {
      composer.actions = inputActions ?? null;
      return () => { if (composer.actions === inputActions) composer.actions = null; };
    }, [inputActions]);
    const active = useConversation(value => value).activeTargets.size > 0 ||
      (!session.blank && !session.awaitingFirstTurn) || session.running;
    const phase = active ? 'active' : session.promptAttempted ? 'engaging' : 'blank';
    const summaryBlank = useSessions(state => state.byId[sessionId]?.blank);
    const settling = phase === 'blank' && session.openState === 'loading' && summaryBlank !== true;
    const hero = phase === 'blank' && (session.openState === 'open' || summaryBlank === true);
    return renderFactorySlot('conversation.content', {
      variant: 'embedded', phase: settling ? 'settling' : hero ? 'hero' : 'active', hero,
      onWorkspaceSelected: openWorkspace,
    }, { slots: { views: ChatView } });
  }

  function LibraryChatHeader({ sessionId }) {
    const [pending, setPending] = useState(false);
    const title = useSyncExternalStore(subscribeSessions, () => sessionList().byId?.[sessionId]?.displayTitle ?? '');
    return h('div', { className: 'dcl-chat-head' },
      h('span', { className: 'dcl-chat-title', title: '书库专用会话，在“Calibre 书库”工作区里' }, title || '书库对话'),
      h('button', { type: 'button', className: 'dcl-icon', disabled: pending, title: '新对话', 'aria-label': '在书库工作区开始新的对话',
        onClick: async () => { setPending(true); await resolveLibrarySession({ fresh: true }); setPending(false); } },
        h(Icon, { name: 'NewChat', size: 16, fallback: svg(16, h('path', { d: 'M12 5v14M5 12h14' })) })),
      h('button', { type: 'button', className: 'dcl-icon', title: '在主界面打开', 'aria-label': '在主界面打开这个会话',
        onClick: () => { try { ctx.uiWorkspace.openSession(sessionId); } catch { /* not available */ } } },
        h(Icon, { name: 'RightUp', size: 16, fallback: svg(16, h('path', { d: 'M8 16L16 8M9 8h7v7' })) })));
  }

  function LibraryPanel({ SessionProvider, renderSlot }) {
    const { sessionId, status, error } = useStore(libSession);
    useEffect(() => { if (!sessionId && status === 'idle') void resolveLibrarySession(); }, [sessionId, status]);
    const reference = useRetainedSession(sessionId ?? undefined);
    const { busy, loading } = useStore(library.store);
    const panel = useRef(null);
    const compact = useWidth(panel) <= 760;
    const [showChat, setShowChat] = useState(false);
    const [collapsed, setCollapsed] = useState(false);
    const chatVisible = compact ? showChat : !collapsed;
    const toggleChat = () => compact ? setShowChat(!showChat) : setCollapsed(!collapsed);
    const onAsk = (text) => {
      const problem = askAI(text);
      library.notice(problem);
      if (!problem && !chatVisible) toggleChat();
    };
    return h('section', { ref: panel, className: 'dsh-calibre-panel', 'data-calibre-panel': '' },
      h('header', { className: 'dsh-calibre-header', 'data-window-drag': '' },
        h('span', { className: 'dsh-calibre-title' }, h(LibraryIcon), LABEL),
        compact && showChat ? null : h(QualitySummary),
        h('button', {
          type: 'button', className: 'dsh-calibre-icon-button', title: '刷新书库', 'aria-label': '刷新书库',
          disabled: busy || loading, onClick: () => library.navigate('refresh'),
        }, h(Icon, { name: 'Refresh', size: 16, fallback: h(ReloadIcon) })),
        h('button', { type: 'button', className: 'dcl-icon dcl-chat-toggle', 'aria-pressed': chatVisible,
          title: chatVisible ? '收起书库对话' : '打开书库对话', onClick: toggleChat },
          compact && showChat ? h(Chevron, { dir: 'Left', size: 16 }) : svg(16, h('path', { d: 'M20 11.5a8 8 0 0 1-8 8 9 9 0 0 1-4-.9L3 20l1.5-4.5A8 8 0 1 1 20 11.5Z' })),
          compact && showChat ? '返回书库' : h('span', { className: 'dcl-chat-label' }, 'AI 对话'))),
      h('div', { className: 'dsh-calibre-body' },
        h(LibraryMain, { hidden: compact && showChat, onAsk }),
        h('aside', { className: 'dsh-calibre-chat', hidden: !chatVisible, 'aria-label': 'AI 对话' },
          reference
            ? h(Fragment, null, h(LibraryChatHeader, { sessionId }), h('div', { className: 'dcl-chat-body' }, h(SessionProvider, { session: reference }, renderSlot(CHAT, {}))))
            : h('div', { className: 'dsh-calibre-empty' },
              status === 'error'
                ? h(Fragment, null, h('span', { className: 'dcw-error' }, error), h('button', { type: 'button', onClick: () => resolveLibrarySession() }, '重试'))
                : h('span', null, '正在准备书库对话…')))));
  }

  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main', key: PANEL,
    children: { [CHAT]: { kind: 'single', scope: 'session', inject: chatInjected } },
  }, LibraryPanel));
  ctx.slots.inject(CHAT, () => ctx.slots.register({ name: CHAT }, LibraryConversation));
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist', id: PANEL, order: 30, label: LABEL,
  }, LibraryIcon));
}

export { registerPanel };
