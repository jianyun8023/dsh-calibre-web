import z from '@deepseek-ai/schemastery';
import { defineTool } from '@deepseek-ai/dsh-tools';
import { startPreview } from './preview.mjs';

export const name = 'calibre-content-server';
export const inject = ['tools'];

export const Config = z.object({
  baseUrl:z.string().default(''),
  nativePreviewPort:z.number().default(43856).volatile(),
  nativePreviewKey:z.string().default('').volatile(),
  libraryId:z.string().default('library').volatile(),
});

export function apply(ctx, config = {}) {
  const base = config.baseUrl || process.env.CALIBRE_BASE_URL;
  if (!base) return;
  const port = config.nativePreviewPort?.get();
  const entryKey = config.nativePreviewKey?.get();
  const native = !!entryKey;
  if (native && (!Number.isSafeInteger(port) || port < 1024 || port > 65535)) {
    throw Error('Invalid native preview port');
  }
  const ready = startPreview({upstream:base,webOrigin:process.env.CALIBRE_DSH_ORIGIN,
    ...(native ? {port,entryKey} : {})});
  ready.then(p=>{
    if (native) console.info('[Calibre] Desktop preview ready on loopback');
    else console.info('[Calibre] Open this URL in the DSH Sidebar Browser: '+p.url);
  }, e=>console.error('[Calibre] '+e.message));
  ctx.effect(()=>()=>{ void ready.then(p=>p.close(),()=>{}); });
  function add(name, description, parameters, execute) {
    ctx.tools.register(defineTool({name,description,parameters,
      output:{schema:{type:'string'},render:(_a,value)=>[{type:'text',text:value}]},
      async execute(a,e){return JSON.stringify(await execute(await ready,a,e));}}));
  }
  add('calibre_current_page','Read the latest verified list/search page or detail in the single local Calibre preview; never reruns its search.',{},p=>p.current()??{status:'no_verified_page'});
  add('calibre_get_book','Read metadata for a book from the verified current page only.',
    {id:{type:'number',required:true}},(p,a,e)=>p.book(a.id,e.signal));
  add('calibre_navigate','Operate the native Calibre preview using search, next, previous, list, back, or detail. For search send the query in value; for detail send a current-page book ID as a string. Read current page again to verify navigation.',
    {action:{type:'string',required:true},value:{type:'string'}},
    (p,a)=>['search','next','previous','detail','list','back'].includes(a.action)?p.command(a.action,a.value):{status:'unsupported_action'});
  add('calibre_draft_title','Fill, but never submit or save, the native title field in an already-open metadata editor, if the current account and page expose it.',
    {title:{type:'string',required:true}},(p,a)=>p.command('draft_title',a.title));
}
