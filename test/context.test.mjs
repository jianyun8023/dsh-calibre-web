import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageContext } from '../src/context.mjs';

test('search metadata and explicit current-page selection only', () => {
  const input = {page:'search', query:'系统架构', total:86, pageNumber:1,
    visibleBookIds:[12,35,68,91,12,-7], selectedBookIds:[12,35,999],
    sort:'title', filters:{authorId:9,token:'secret'}, html:'<p>no</p>', cookie:'secret'};
  assert.deepEqual(pageContext(input), {
    version:1, app:'calibre-web', page:'search', query:'系统架构', total:86,
    pageNumber:1, visibleBookIds:[12,35,68,91], selectedBookIds:[12,35],
    sort:'title', filters:{authorId:9},
  });
});
test('a page does not default to selecting its visible books', () => {
  assert.deepEqual(pageContext({page:'list', visibleBookIds:[4,5]}).selectedBookIds, []);
});
test('changing the visible page drops stale selection', () => {
  assert.deepEqual(pageContext({page:'search', pageNumber:2, visibleBookIds:[5], selectedBookIds:[1]}).selectedBookIds, []);
});
test('both book and shelf require valid identifiers; reader is not in V1', () => {
  assert.equal(pageContext({page:'book',bookId:2}).bookId, 2);
  assert.equal(pageContext({page:'shelf',shelfId:3}).shelfId, 3);
  for (const p of [{page:'book',bookId:'2'}, {page:'shelf',shelfId:0}, {page:'reader'}]) {
    assert.throws(() => pageContext(p), TypeError);
  }
});
test('limits the text and number of IDs passed to the model', () => {
  const c = pageContext({page:'search',query:'x'.repeat(300),visibleBookIds:Array.from({length:150},(_,i)=>i+1),total:0});
  assert.equal(c.query.length,256);
  assert.equal(c.visibleBookIds.length,100);
  assert.equal(c.total,0);
});
