import { createRuntime, readField } from './infrastructure/runtime.mjs';
import { createLibrarySession } from './infrastructure/library-session.mjs';
import { createDoubanClient } from './infrastructure/douban.mjs';
import { readEpubEvidence } from './infrastructure/epub-evidence.mjs';
import { createLibraryView } from './application/library-view.mjs';
import { createLibraryQueries } from './application/library-queries.mjs';
import { createEvidenceReader } from './application/book-evidence.mjs';
import { createCatalog } from './application/catalog.mjs';
import { registerTools } from './host/tools.mjs';
import { registerHttp } from './host/http-api.mjs';
import { applyFixesKind, updateMetadataKind, decisionsKind } from './host/action-cards.mjs';

export { Config } from './host/config.mjs';
export const name = 'calibre-content-server';
export const inject = ['tools'];

export function apply(ctx, config = {}) {
  const runtime = createRuntime(ctx, config);
  const view = createLibraryView(runtime);
  const queries = createLibraryQueries(runtime, view);
  const evidence = createEvidenceReader(runtime, { read: readEpubEvidence });
  const catalog = createCatalog(runtime, {
    client: createDoubanClient(),
    enabled: () => readField(config, 'catalogLookup') !== false,
  });
  const librarySession = createLibrarySession(ctx);
  void runtime.refresh();
  ctx.on('loader/volatile-update', () => { void runtime.refresh(); });
  ctx.effect(() => () => runtime.close(), 'calibre: connection');

  registerTools(ctx, { runtime, view, queries, evidence, catalog });
  registerHttp(ctx, { runtime, view, queries, librarySession });
  ctx.inject(['actionCards'], (cards) => {
    const services = { runtime, actionCards: cards.actionCards, onWritten: () => view.invalidate() };
    cards.effect(() => cards.actionCards.register(applyFixesKind(services)), 'calibre: fix cards');
    cards.effect(() => cards.actionCards.register(updateMetadataKind(services)), 'calibre: metadata cards');
    cards.effect(() => cards.actionCards.register(decisionsKind(services)), 'calibre: decision cards');
  });
}
