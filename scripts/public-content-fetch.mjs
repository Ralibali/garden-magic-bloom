/** Read the complete published set even when PostgREST caps a response below the requested page size. */
export async function fetchPublicRows(config, table, query, fetchImpl = fetch) {
  if (!config.url || !config.key) return null;
  const rows = [];
  for (let offset = 0; ;) {
    const url = new URL(config.url.replace(/\/$/, '') + '/rest/v1/' + table);
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    url.searchParams.set('limit', '250');
    url.searchParams.set('offset', String(offset));
    const response = await fetchImpl(url, {
      headers: { apikey: config.key, Authorization: 'Bearer ' + config.key, Accept: 'application/json', Prefer: 'count=exact' },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(table + ': HTTP ' + response.status);
    const page = await response.json();
    if (!Array.isArray(page)) throw new Error(table + ': Expected a row array');
    const total = response.headers.get('content-range')?.match(/\/(\d+)$/)?.[1];
    if (!page.length && total !== undefined && offset < Number(total)) {
      throw new Error(table + ': Incomplete result (' + offset + '/' + total + ')');
    }
    rows.push(...page);
    offset += page.length;
    if (!page.length || (total !== undefined && offset >= Number(total))) return rows;
  }
}
