// Classify existing tracking links, never words in a label or URL substring.
// Other paid links must carry an explicit rel="sponsored" in the article HTML.
// This does not create links or approve an affiliate program for this site.
const trackingPaths = new Map([
  ['at.adtraction.com', new Set(['/t/t'])],
  ['track.adtraction.com', new Set(['/t/t'])],
  ['awin1.com', new Set(['/awclick.php', '/cread.php', '/pclick.php', '/cshow.php'])],
  ['www.awin1.com', new Set(['/awclick.php', '/cread.php', '/pclick.php', '/cshow.php'])],
  ['clk.tradedoubler.com', new Set(['/click'])],
  ['www.clk.tradedoubler.com', new Set(['/click'])],
  ['addrevenue.io', new Set(['/t'])],
]);

/**
 * Endpoint formats:
 * https://help.adtraction.com/en/articles/1563109-get-started-with-epi
 * https://success.awin.com/articles/en_US/Knowledge/What-does-an-affiliate-link-look-like
 * https://dev.tradedoubler.com/crossdevice/publisher/
 * Addrevenue's /t endpoint is also used by blogSponsoredOffer.mjs.
 */
export function isBlogAffiliateLink(href) {
  if (typeof href !== 'string' || !href) return false;
  if (!/^(?:https?:)?\/\//i.test(href)) return false;
  // URL parsing otherwise removes some controls and treats backslashes as '/'.
  for (const character of href) {
    const code = character.charCodeAt(0);
    if (code <= 32 || code === 127 || character === '\\') return false;
  }
  try {
    const url = new URL(href.startsWith('//') ? `https:${href}` : href);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) return false;
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    const path = url.pathname.replace(/\/$/, '');
    if (host === 'adtr.co') return /^\/[a-z0-9]+$/i.test(path);
    return trackingPaths.get(host)?.has(path) ?? false;
  } catch {
    return false;
  }
}
