const host = "odlingsdagboken.com";
const key = "cf82dd06e2cee2bb8a1101be1c96df38";
const endpoints = ["https://api.indexnow.org/indexnow", "https://www.bing.com/indexnow"];

export async function submitIndexNow(paths: string[]) {
  const urlList = [...new Set(paths.map(path => `https://${host}${path.startsWith("/") ? path : "/" + path}`))];
  const body = JSON.stringify({ host, key, keyLocation: `https://${host}/${key}.txt`, urlList });
  const results: { endpoint: string; status: number; ok: boolean }[] = [];

  // Participating engines share submissions. Fall back only when the first did not accept.
  for (const endpoint of endpoints) {
    let status = 0;
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body,
        signal: AbortSignal.timeout(8000),
      });
      status = response.status;
      await response.body?.cancel();
    } catch (error) {
      console.error("IndexNow request failed", endpoint, error);
    }
    const ok = status === 200 || status === 202;
    results.push({ endpoint, status, ok });
    if (ok) return { accepted: true, urlList, results };
  }
  return { accepted: false, urlList, results };
}
