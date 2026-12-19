// DSH rc.4 lazy Client factory, analogous to the sidebar Browser client entry.
window.__ModuleLoader__.load({
  id: 'dsh-calibre-web',
  factory: () => ({
    inject: ['shortcuts', 'sidebarRight', 'sidebarRightTabs'],
    apply(ctx, config) {
      ctx.effect(() => ctx.shortcuts.register({
        id: 'calibre.preview.open',
        label: () => '打开 Calibre 书库',
        aliases: ['calibre', 'book library'],
        defaults: {
          'desktop:macos': {code:'KeyL', modifiers:['primary','alt','shift']},
          'web:macos': {code:'KeyL', modifiers:['primary','alt','shift']},
        },
        regions: ['page', 'editable', 'terminal'],
        modals: [],
        resolve() {
          const key = config.nativePreviewKey?.get();
          const port = config.nativePreviewPort?.get();
          const library = config.libraryId?.get() || 'library';
          if (!/^[a-f0-9]{48}$/.test(key || '') || !Number.isInteger(port) || port < 1024 || port > 65535) {
            return {status:'blocked', reason:'Calibre 书库尚未配置'};
          }
          const suffix = new URLSearchParams({library_id:library,panel:'book_list'}).toString();
          const url = 'http://127.0.0.1:' + port + '/?preview=' + key + '#' + suffix;
          return {status:'handled',run:()=>ctx.sidebarRight.openTab('browser',{params:{url},revealIfOpened:true})};
        },
      }), 'calibre: open native preview');
    },
  }),
});
