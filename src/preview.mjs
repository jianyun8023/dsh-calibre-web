import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { pageContext } from './context.mjs';

const browserCode = await readFile(new URL('./page-bridge.js', import.meta.url), 'utf8');
const browsable = /^(?:\/ajax-setup|\/(?:favicon\.(?:png|svg)|apple-touch-icon\.png|manifest\.json)|\/icon\/[A-Za-z0-9_.-]+|\/get\/(?:thumb|cover)\/[A-Za-z0-9_.~%-]+(?:\/[A-Za-z0-9_.~%-]+){0,3}|\/interface-data\/(?:init|books-init|newly-added|get-books|book-metadata\/\d+|update(?:\/[A-Za-z0-9_.-]+)?))$/;
const latestTtl = 5500;
const small = 16 * 1024;
const token = () => randomBytes(24).toString('hex');
const ids = (a) => Array.isArray(a) && a.length <= 200 && a.every(n => Number.isSafeInteger(n) && n > 0) ? a : null;
const num = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;
const bounded = async (stream, limit) => {
  const chunks = []; let count = 0;
  for await (const chunk of stream ?? []) {
    count += chunk.length;
    if (count > limit) throw Error('Payload too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
};
const short = (v) => typeof v === 'string' ? v.slice(0, 300) : '';

export async function startPreview({ upstream, port = 0, webOrigin, entryKey }) {
  const base = new URL(upstream);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash ||
      !/^\/(?:[A-Za-z0-9_-]+\/)*$/.test(base.pathname.endsWith('/') ? base.pathname : base.pathname + '/')) {
    throw Error('Set a trusted Calibre Content Server base URL without credentials or query.');
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  if (webOrigin && !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(webOrigin)) throw Error('Expected a loopback DSH Web origin');
  if (entryKey !== undefined && !/^[a-f0-9]{48}$/.test(entryKey)) throw Error('Invalid local preview access');
  const entry = entryKey ?? token();
  let tab = '', observed, candidates = [], pending, completion, origin;
  const headers = {
    'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'; frame-ancestors " + (webOrigin || "'none'"),
  };
  const json = (res, code, value) => res.writeHead(code, {...headers,'Content-Type':'application/json'}).end(JSON.stringify(value));
  const current = () => observed && Date.now()-observed.at < latestTtl ? observed.value : null;
  const fail = (msg) => { throw Error(msg); };
  async function browse(req, res) {
    if (req.headers.host !== new URL(origin).host || !req.url?.startsWith('/') || req.url.startsWith('//')) return json(res,403,{error:'Invalid local host'});
    const u = new URL(req.url, origin);
    const p = u.pathname;
    if (p === '/__dsh_calibre/tick' && req.method === 'POST') {
      if (req.headers.origin !== origin || !req.headers['content-type']?.startsWith('application/json')) return json(res,403,{});
      const b = JSON.parse((await bounded(req, small)).toString());
      if (typeof b.tab !== 'string' || !tab || b.tab !== tab) return json(res,403,{});
      if (completion && b.done?.id === completion.id) {
        const x = completion; completion = undefined; x.finish({status:b.done.ok === true ? 'applied_in_preview' : 'unavailable_on_this_page'});
      }
      const s = b.state;
      observed = undefined;
      if (s && typeof s.library === 'string' && /^[\w.-]{1,80}$/.test(s.library) && num(s.offset,10000000)) {
        const visible = ids(s.ids);
        if (s.page === 'book' && num(s.book,Number.MAX_SAFE_INTEGER) && s.book > 0) {
          observed = {at:Date.now(), value:{...pageContext({page:'book',bookId:s.book}),libraryId:s.library,editing:s.editing===true}};
        } else if (s.page === 'search' || s.page === 'list') {
          const hit = candidates.find(c=>c.library===s.library && c.query===s.query && c.offset===s.offset &&
            visible && visible.length===c.ids.length && visible.every((id,i)=> id===c.ids[i]));
          if (hit) observed = {at:Date.now(), value:{...pageContext({
            page:s.page, query:s.query, pageNumber:Math.floor(s.offset / Math.max(1,s.size || hit.ids.length))+1,
            total:hit.total, visibleBookIds:hit.ids,
          }),libraryId:s.library,offset:s.offset,total:hit.total,pageResultCount:hit.ids.length,idsTruncated:hit.ids.length>100}};
        }
      }
      const cmd = pending; pending = undefined;
      return json(res,200,{cmd:cmd??null});
    }
    if (p === '/__dsh_calibre/bridge.js' && req.method === 'GET') {
      if (u.searchParams.get('tab') !== tab || !tab) return json(res,403,{});
      return res.writeHead(200,{...headers,'Content-Type':'text/javascript; charset=utf-8'}).end(browserCode);
    }
    if (p === '/service_worker.js') return json(res,404,{});
    const isIndex = p==='/' && req.method==='GET' && u.searchParams.get('preview')===entry;
    const isMore = p==='/interface-data/more-books' && req.method==='POST';
    if (!isIndex && (!tab || (!isMore && (req.method!=='GET' || !browsable.test(p))))) {
      return json(res,405,{error:'Outside the read-only preview'});
    }
    const url = new URL(p.slice(1),base);
    if (!isIndex) url.search=u.search;
    let body;
    if (isMore) {
      if (req.headers.origin!==origin || !req.headers['content-type']?.startsWith('application/json')) return json(res,403,{});
      const d=JSON.parse((await bounded(req,small)).toString());
      if (!num(d.offset,10000000) || typeof d.query!=='string' || d.query.length>1024 ||
          typeof d.vl!=='string' || d.vl.length>256) return json(res,400,{});
      const sortOk = (v) => typeof v==='string' && /^[\w#.,-]{0,128}$/.test(v);
      const sortListOk = (v) => sortOk(v) || (Array.isArray(v) && v.length<=8 && v.every(sortOk));
      if (!sortListOk(d.sort) || !sortListOk(d.sort_order)) return json(res,400,{});
      const n=url.searchParams.get('num');
      if (n!==null && (!/^[1-9]\d{0,2}$/.test(n) || Number(n)>200)) return json(res,400,{});
      body=JSON.stringify({offset:d.offset,query:d.query,sort:d.sort,sort_order:d.sort_order,vl:d.vl});
    }
    const response=await fetch(url,{method:req.method,body,headers:body?{'Content-Type':'application/json'}:{},
      redirect:'manual',signal:AbortSignal.timeout(11000)});
    if (!response.ok) { await response.body?.cancel(); return json(res,response.status===401?401:502,{error:'Calibre refused the read'}); }
    const type = response.headers.get('content-type') ?? 'application/octet-stream';
    let data=await bounded(response.body,8*1024*1024);
    if (p === '/ajax-setup' && type.startsWith('application/json')) {
      const setup=JSON.parse(data.toString());
      return json(res,200,{ajax_timeout:num(setup.ajax_timeout,120)?setup.ajax_timeout:30,
        auto_reload_port:0,allow_console_print:false,in_develop_mode:false});
    }
    if (isIndex) {
      if (!type.startsWith('text/html') || !response.headers.get('server')?.startsWith('calibre ') ||
          response.headers.has('content-security-policy') || response.headers.has('x-frame-options') ||
          response.headers.has('set-cookie')) return json(res,409,{error:'Requires anonymous Calibre Content Server with no embedding restriction'});
      tab=token(); observed=undefined; candidates=[]; pending=undefined;
      const html=data.toString('utf8');
      if (!/<head[^>]*>/i.test(html)) return json(res,502,{});
      data=Buffer.from(html.replace(/<head[^>]*>/i, match=>match+'<script src="/__dsh_calibre/bridge.js?tab='+tab+'"></script>'));
    } else if (/^\/interface-data\/(init|books-init|more-books)$/.test(p) && type.startsWith('application/json')) {
      const j=JSON.parse(data.toString()), c=j.search_result;
      if (c && ids(c.book_ids) && typeof c.library_id==='string' && typeof c.query==='string' &&
        num(c.offset,10000000) && num(c.total_num,Number.MAX_SAFE_INTEGER)) {
        candidates.unshift({library:c.library_id,query:c.query,offset:c.offset,ids:c.book_ids,total:c.total_num});
        candidates.length=Math.min(candidates.length,12);
      }
    }
    res.writeHead(200,{...headers,'Content-Type':type}).end(data);
  }
  const server=createServer((req,res)=>browse(req,res).catch(()=>{ if (!res.headersSent) json(res,502,{error:'Preview unavailable'}); else res.end(); }));
  server.listen(port,'127.0.0.1');
  await once(server,'listening');
  origin='http://127.0.0.1:'+server.address().port;
  return {
    url: origin+'/?preview='+entry, current,
    async book(id, signal) {
      const c=current();
      if (!c || (!c.visibleBookIds.includes(id) && c.bookId!==id)) fail('Book is outside the verified current page');
      const r=await fetch(new URL('ajax/book/'+id+'/'+encodeURIComponent(c.libraryId),base),{redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(6000)])});
      if (!r.ok || !r.headers.get('content-type')?.startsWith('application/json')) fail('Book could not be read');
      const b=JSON.parse((await bounded(r.body,1024*1024)).toString());
      const strings=(v)=>Array.isArray(v)?v.slice(0,30).map(short):[];
      return {id,title:short(b.title),authors:strings(b.authors),tags:strings(b.tags),formats:strings(b.formats),isbn:short(b.identifiers?.isbn)};
    },
    command(action,value) {
      if (!current() || !tab) return Promise.resolve({status:'no_verified_page'});
      if (completion) return Promise.resolve({status:'busy'});
      if (!['search','next','previous','detail','list','back','draft_title'].includes(action)) return Promise.resolve({status:'unsupported_action'});
      if (action==='detail' && (!/^\d+$/.test(value) || !current().visibleBookIds.includes(Number(value)))) return Promise.resolve({status:'book_not_on_page'});
      if (action==='draft_title' && (!value?.trim() || !current().bookId || !current().editing)) return Promise.resolve({status:'open_the_books_native_editor_first'});
      if (action==='search' && !value?.trim()) return Promise.resolve({status:'query_required'});
      return new Promise(resolve=>{
        const id=token();
        const timer=setTimeout(()=>{pending=undefined;completion=undefined;resolve({status:'preview_did_not_confirm'});},3500);
        completion={id,finish(v){clearTimeout(timer);resolve(v);}};
        pending={id,action,value:short(value),bookId:current().bookId};
      });
    },
    close(){server.close(); server.closeAllConnections();},
  };
}
