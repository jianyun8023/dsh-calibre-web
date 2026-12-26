import { APPLY_ACTION, UPDATE_ACTION, DECISIONS_ACTION } from '../src/shared/protocol.mjs';
import { h } from './core/react.js';
import { PANEL, LABEL } from './core/labels.js';
import { CSS } from './styles.js';
import { LibraryIcon } from './core/components.js';
import { TOOL_TITLES, makeToolView, makeFenceCard } from './cards/tool-cards.js';
import { UpdateMetadataBody, DecisionsBody, ApplyFixesBody } from './cards/action-cards.js';
import { library } from './core/library-state.js';
import { SettingsPage } from './settings.js';
import { registerPanel } from './panel.js';

const SETTINGS_ID = 'calibre-library';
const FENCE = 'calibre-books';

export default {
  inject: ['slots', 'layout', 'shortcuts', 'sessions', 'uiWorkspace'],
  // `workspaces` is read optionally (archived Sessions).
  apply(ctx, config) {
    const style = document.createElement('style');
    style.dataset.plugin = 'dsh-calibre-web';
    style.textContent = CSS;
    document.head.append(style);
    ctx.effect(() => () => style.remove(), 'calibre: styles');

    function openBook(libraryId, bookId) {
      try { ctx.layout.selectPanel(PANEL); } catch { /* the panel is not registered */ }
      void library.navigate('detail', bookId, libraryId || undefined);
    }

    registerPanel(ctx);

    // Tool result cards.
    const ToolView = makeToolView(openBook);
    ctx.slots.inject('tool.call.toolview', function* () {
      for (const key of Object.keys(TOOL_TITLES)) yield ctx.slots.register({ name: 'tool.call.toolview', key }, ToolView);
    });

    // Inline book cards: ```calibre-books {"ids":[...]}.
    ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
      name: 'conversation.chat.markdown.fence', key: FENCE, id: 'dsh-calibre-web/books',
    }, makeFenceCard(openBook)));

    // The fix confirmation card's body, while the card frame is composed.
    ctx.inject(['actionCards', 'locale'], (cards) => {
      cards.effect(() => cards.locale.register('calibreCards', { zh: { title: LABEL }, en: { title: 'Calibre library' } }), 'calibre: card locale');
      cards.effect(() => cards.actionCards.register({ action: APPLY_ACTION, locale: 'calibreCards', Body: ApplyFixesBody }), 'calibre: fix card');
      cards.effect(() => cards.actionCards.register({ action: UPDATE_ACTION, locale: 'calibreCards', Body: UpdateMetadataBody }), 'calibre: metadata card');
      cards.effect(() => cards.actionCards.register({ action: DECISIONS_ACTION, locale: 'calibreCards', Body: DecisionsBody }), 'calibre: decision card');
    });

    // Settings page. The settings domain and credential Remote are optional
    // services, read when the page renders.
    ctx.slots.inject('settings.section', () => ctx.slots.register({
      name: 'settings.section', id: SETTINGS_ID, order: 60, label: () => LABEL,
    }, function CalibreSettingsSection() {
      return h(SettingsPage, { configForms: ctx.get('configForms'), credentials: ctx.get('remote.credentials') });
    }));
    ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
      name: 'settings.section.icon', id: SETTINGS_ID, label: LABEL,
    }, ({ size = 16 }) => h(LibraryIcon, { size })));

    ctx.effect(() => ctx.shortcuts.register({
      id: 'calibre.preview.open',
      label: () => '打开 ' + LABEL,
      aliases: ['calibre', 'book library'],
      defaults: {
        'desktop:macos': { code: 'KeyL', modifiers: ['primary', 'alt', 'shift'] },
        'web:macos': { code: 'KeyL', modifiers: ['primary', 'alt', 'shift'] },
      },
      regions: ['page', 'editable', 'terminal'],
      modals: [],
      resolve: () => ({ status: 'handled', run: () => ctx.layout.selectPanel(PANEL) }),
    }), 'calibre: open library panel');
  },
};
