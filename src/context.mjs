// Boundary from a trusted UI adapter to model context. This is not authorization.
const pages = new Set(['list', 'search', 'book', 'shelf']);
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const text = (s, max) => typeof s === 'string' ? s.trim().slice(0, max) : '';
const ids = (values) => [...new Set(Array.isArray(values) ? values.filter(positive) : [])].slice(0, 100);

export function pageContext(input) {
  if (!input || !pages.has(input.page)) throw new TypeError('Unsupported V1 page');
  const { page } = input;
  if (page === 'book' && !positive(input.bookId)) throw new TypeError('Invalid book ID');
  if (page === 'shelf' && !positive(input.shelfId)) throw new TypeError('Invalid shelf ID');

  const visibleBookIds = ids(input.visibleBookIds);
  const visible = new Set(visibleBookIds);
  const ctx = {
    version: 1, app: 'calibre-web', page,
    visibleBookIds,
    selectedBookIds: ids(input.selectedBookIds).filter((id) => visible.has(id)),
  };
  if (page === 'book') ctx.bookId = input.bookId;
  if (page === 'shelf') ctx.shelfId = input.shelfId;
  if (page !== 'book' && positive(input.pageNumber)) ctx.pageNumber = input.pageNumber;
  if (page === 'search') {
    ctx.query = text(input.query, 256);
    if (Number.isSafeInteger(input.total) && input.total >= 0) ctx.total = input.total;
  }
  if (page === 'search' || page === 'list') {
    // Explicit filter types; raw query dictionaries may carry session state.
    if (['title', 'author', 'recent'].includes(input.sort)) ctx.sort = input.sort;
    const filter = Object.fromEntries(['authorId', 'tagId', 'seriesId']
      .filter((key) => positive(input.filters?.[key]))
      .map((key) => [key, input.filters[key]]));
    if (Object.keys(filter).length) ctx.filters = filter;
  }
  return ctx;
}
