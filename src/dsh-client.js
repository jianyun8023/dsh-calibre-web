// DSH rc.4 Client factory. Both entry points reveal the same sandboxed Browser tab.
window.__ModuleLoader__.load({
  id: 'dsh-calibre-web',
  factory(require) {
    const { createElement: h, useState } = require('react');
    return {
      inject: ['slots', 'layout', 'shortcuts', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx, config) {
        const label = 'Calibre 书库';
        const slot = 'sidebar.footer.action';

        function resolve() {
          const key = config.nativePreviewKey?.get();
          const port = config.nativePreviewPort?.get();
          const library = config.libraryId?.get() || 'library';
          if (!/^[a-f0-9]{48}$/.test(key || '') || !Number.isInteger(port) || port < 1024 || port > 65535) {
            return { status: 'blocked', reason: 'Calibre 书库尚未配置' };
          }
          const fragment = new URLSearchParams({ library_id: library, panel: 'book_list' });
          const url = 'http://127.0.0.1:' + port + '/?preview=' + key + '#' + fragment;
          return {
            status: 'handled',
            run() {
              if (ctx.sidebarRight.mounted.getSnapshot() === undefined) ctx.layout.selectPanel(null);
              // A stable non-secret key reveals the existing occurrence rather than
              // opening duplicate previews. Transient content closes on app reload.
              ctx.sidebarRight.openContent('browser', { url }, { key: 'dsh-calibre-web.preview' });
            },
          };
        }

        function SidebarEntry({ wide }) {
          const [notice, setNotice] = useState('');
          function open() {
            const action = resolve();
            if (action.status === 'blocked') return setNotice(action.reason);
            try {
              action.run();
              setNotice('');
            } catch {
              setNotice('暂时无法打开书库，请先返回会话再试');
            }
          }
          const icon = h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
            h('path', { d: 'M12 6a7 7 0 0 0-9-2v14a7 7 0 0 1 9 2 7 7 0 0 1 9-2V4a7 7 0 0 0-9 2v14' }));
          return h('div', { style: { flex: '1 1 auto', minWidth: 0, padding: wide ? '0 8px' : 0 } },
            h('button', {
              type: 'button', title: label, 'aria-label': label,
              'aria-keyshortcuts': 'Meta+Alt+Shift+L', onClick: open,
              style: {
                display: 'flex', alignItems: 'center', justifyContent: wide ? 'start' : 'center',
                gap: 6, width: wide ? '100%' : 36, minHeight: 32, padding: wide ? '0 7px' : 0,
                color: 'inherit', font: 'inherit', cursor: 'pointer', border: 0,
                borderRadius: 6, background: 'transparent', textAlign: 'start',
              },
            }, icon, wide ? label : null),
            notice ? h('span', { role: 'status', style: { fontSize: 12 } }, notice) : null);
        }

        ctx.slots.inject(slot, () => ctx.slots.register({
          name: slot, id: 'dsh-calibre-web.preview',
        }, SidebarEntry));
        ctx.effect(() => ctx.shortcuts.register({
          id: 'calibre.preview.open',
          label: () => '打开 ' + label,
          aliases: ['calibre', 'book library'],
          defaults: {
            'desktop:macos': { code: 'KeyL', modifiers: ['primary', 'alt', 'shift'] },
            'web:macos': { code: 'KeyL', modifiers: ['primary', 'alt', 'shift'] },
          },
          regions: ['page', 'editable', 'terminal'],
          modals: [],
          resolve,
        }), 'calibre: open native preview');
      },
    };
  },
});
