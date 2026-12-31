// Reads through the injected Calibre client that several use cases share.

/** Raw metadata of one book; null when it is missing or unreadable. */
export async function readBook(client, libraryId, id, signal) {
  return (await client.books(libraryId, [id], signal))?.[String(id)] ?? null;
}

/** Raw metadata keyed by id, read in batches of 200 with four requests in flight. */
export async function readBooks(client, libraryId, ids, signal) {
  const batches = [];
  for (let i = 0; i < ids.length; i += 200) batches.push(ids.slice(i, i + 200));
  const raw = {};
  let next = 0;
  async function worker() {
    while (next < batches.length) Object.assign(raw, await client.books(libraryId, batches[next++], signal));
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  return raw;
}
