(() => {
  'use strict';
  const tab = new URL(document.currentScript.src).searchParams.get('tab');
  let done, busy = false;
  const route = () => new URLSearchParams(location.hash.slice(1));
  const shown = (x) => x && x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden';
  function state() {
    const p = route(), panel = p.get('panel'), mode = p.get('mode');
    const library = p.get('library_id') || document.querySelector('[data-library_id]')?.dataset.library_id;
    if (!library || (mode && mode !== 'book_list')) return null;
    const offset = Number(p.get('offset') || 0), size = Number(p.get('num') || 0);
    if (['book_details','edit_metadata'].includes(panel)) {
      const book=Number(p.get('book_id'));
      const selector=panel==='edit_metadata'?'.edit-metadata-panel [data-ctype]':'.book-details-panel .cs-bd-details';
      if (![...document.querySelectorAll(selector)].some(shown)) return null;
      const editing=panel==='edit_metadata' && [...document.querySelectorAll('.edit-metadata-panel input[name="title"]')].some(shown);
      return {library, page:'book', book, offset:0, editing};
    }
    if (panel && panel!=='book_list') return null;
    const list=[...document.querySelectorAll('[data-component="book_list"]')].find(shown);
    if (!list) return null;
    const query=p.get('search')||'';
    const ids=[...list.querySelectorAll('.book-list-item[data-book-id]')].map(e=>Number(e.dataset.bookId));
    return {library,page:query?'search':'list',offset,size,query,ids};
  }
  function act(c) {
    const p=route();
    if (c.action==='back') { history.back(); return true; }
    if (c.action==='list') {
      const library=state()?.library;
      if (!library) return false;
      location.hash=new URLSearchParams({library_id:library,panel:'book_list'}).toString(); return true;
    }
    if (c.action==='search') {
      if (!state()?.library) return false;
      location.hash=new URLSearchParams({library_id:state().library,search:c.value,panel:'book_list'}).toString(); return true;
    }
    if (c.action==='next' || c.action==='previous') {
      const sel='.calibre-pager-widget .bottom-row a:'+(c.action==='next'?'last-child':'first-child');
      const a=[...document.querySelectorAll(sel)].find(x=>shown(x)&&x.getAttribute('aria-disabled')==='false');
      if (!a) return false;
      a.click(); return true;
    }
    if (c.action==='detail') {
      const row=[...document.querySelectorAll('.book-list-item[data-book-id]')].find(x=>shown(x)&&x.dataset.bookId===c.value);
      if (!row) return false;
      const next=new URLSearchParams(p); next.set('panel','book_details'); next.set('book_id',c.value);
      location.hash=next.toString(); return true;
    }
    if (c.action==='draft_title') {
      if (p.get('panel')!=='edit_metadata' || Number(p.get('book_id'))!==c.bookId) return false;
      const el=[...document.querySelectorAll('.edit-metadata-panel input[name="title"][type="text"]')].find(x=>shown(x)&&!x.readOnly&&!x.disabled);
      if (!el) return false;
      el.value=c.value;
      el.dispatchEvent(new Event('input',{bubbles:true})); return el.value===c.value;
    }
    return false;
  }
  async function tick() {
    if (busy || document.visibilityState==='hidden') return;
    busy=true;
    try {
      const res=await fetch('/__dsh_calibre/tick',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({tab,state:state(),done}),signal:AbortSignal.timeout(1500)});
      if(res.ok) {
        done=null;
        const {cmd}=await res.json();
        if (cmd) { let ok=false; try {ok=act(cmd);} catch {} done={id:cmd.id,ok}; }
      }
    } catch {} finally {busy=false;}
  }
  setInterval(tick,350);
})();
