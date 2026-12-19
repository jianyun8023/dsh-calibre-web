import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { startPreview } from '../src/preview.mjs';

async function fixture(t) {
  const seen=[];
  const native=createServer((req,res)=>{
    seen.push({method:req.method,url:req.url,auth:req.headers.authorization,cookie:req.headers.cookie});
    res.setHeader('Server','calibre 9.14.0');
    if(req.url==='/') return res.writeHead(200,{'Content-Type':'text/html'}).end('<html><head><title>calibre</title></head><body>original</body></html>');
    if(req.url.startsWith('/interface-data/') || req.url.startsWith('/ajax/book/')) {
      const b=req.url.startsWith('/ajax/book/')?{title:'Dummy',authors:['Nobody'],identifiers:{isbn:'dummy',hidden:'not shared'},comments:'not shared'}:
        {search_result:{library_id:'library',offset:0,query:'demo',total_num:2,book_ids:[1,2]}};
      return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(b));
    }
    return res.writeHead(404).end();
  });
  native.listen(0,'127.0.0.1'); await once(native,'listening');
  const p=await startPreview({upstream:'http://127.0.0.1:'+native.address().port});
  t.after(()=>{p.close();native.close();native.closeAllConnections();});
  const origin=new URL(p.url).origin;
  const index=await (await fetch(p.url)).text();
  const tab=index.match(/tab=([a-f0-9]+)/)?.[1];
  const tick=(state,done,extra={})=>fetch(origin+'/__dsh_calibre/tick',{method:'POST',
    headers:{'Content-Type':'application/json',Origin:origin,...extra},body:JSON.stringify({tab,done,state})});
  return {p,origin,seen,tick,index};
}

test('original HTML, scoped bridge, bounded tool output and no inferred selection',async(t)=>{
  const {p,origin,seen,tick,index}=await fixture(t);
  assert.match(index,/<body>original<\/body>/);
  await fetch(origin+'/interface-data/books-init',{headers:{Authorization:'test',Cookie:'test'}});
  assert.equal(seen.at(-1).auth,undefined);
  assert.equal(seen.at(-1).cookie,undefined);
  const state={page:'search',library:'library',query:'demo',offset:0,ids:[1,2]};
  assert.equal((await tick(state)).status,200);
  assert.deepEqual(p.current().visibleBookIds,[1,2]);
  assert.deepEqual(p.current().selectedBookIds,[]);
  const b=await p.book(1,new AbortController().signal);
  assert.equal(b.title,'Dummy');
  assert.equal(b.comments,undefined);
  await assert.rejects(p.book(3,new AbortController().signal),/outside/);
  await tick({...state,offset:50});
  assert.equal(p.current(),null);
});

test('cross-origin commands and book mutations never reach upstream',async(t)=>{
  const {origin,seen,tick}=await fixture(t);
  assert.equal((await tick({},null,{Origin:'https://example.invalid'})).status,403);
  for(const path of ['/interface-data/set-session-data','/cdb/set-fields/1','/get/epub/1/library']) {
    for(const method of ['GET','POST']) assert.equal((await fetch(origin+path,{method})).status,405);
  }
  assert.deepEqual(seen,[{method:'GET',url:'/',auth:undefined,cookie:undefined}]);
  const ok=await fetch(origin+'/interface-data/more-books?library_id=library',{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({query:'demo',offset:50,sort:'title',sort_order:'asc',vl:''})
  });
  assert.equal(ok.status,200);
  assert.equal(seen.at(-1).url,'/interface-data/more-books?library_id=library');
});

test('draft command binds to an open editor and waits for a browser receipt',async(t)=>{
  const {p,tick}=await fixture(t);
  const book={page:'book',book:1,library:'library',offset:0};
  await tick(book);
  assert.equal((await p.command('draft_title','New title')).status,'open_the_books_native_editor_first');
  await tick({...book,editing:true});
  const done=p.command('draft_title','New title');
  const {cmd}=await (await tick({...book,editing:true})).json();
  assert.equal(cmd.bookId,1);
  assert.equal(cmd.value,'New title');
  await tick({...book,editing:true},{id:cmd.id,ok:true});
  assert.equal((await done).status,'applied_in_preview');
});
