import { dinTradgardProductIssue } from './dinTradgardProducts.mjs';

/** Channel state read from Adtraction on 2026-12-10. Approval is site-specific. */
export const OD_ADTRACTION_CHANNEL = {
  id: '2068978800',
  url: 'https://odlingsdagboken.com',
  status: 'rejected',
  checkedAt: '2026-12-10',
} as const;

export const ADTRACTION_UNAVAILABLE_MESSAGE =
  'Odlingsdagbokens kanal är inte godkänd hos Adtraction. Spara som inaktiv tills Adtraction har godkänt både kanalen och det aktuella programmet.';

type AffiliateLink = { affiliate_url: string; partner?: string | null };

/** Use URL parsing, not an HTML substring check, before rendering a partner CTA. */
export function safeAffiliateUrl(value: string): URL | null {
  try {
    if (!value) return null;
    for (const character of value) {
      const code = character.charCodeAt(0);
      if (code <= 32 || code === 127 || character === '\\') return null;
    }
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    return url;
  } catch {
    return null;
  }
}

export function affiliateProductIssue(product: AffiliateLink): string | null {
  const url = safeAffiliateUrl(product.affiliate_url);
  if (!url) return 'Använd en fullständig HTTPS-länk utan inloggningsuppgifter.';

  const host = url.hostname.replace(/\.$/, '').toLowerCase();
  const adtractionHost = ['adtraction.com', 'adtr.co'].some(domain => host === domain || host.endsWith(`.${domain}`));
  // A custom Adtraction domain still exposes the channel in its /t/t tracking URL.
  const adtractionTracking = url.pathname.replace(/\/$/, '') === '/t/t' && url.searchParams.has('as');
  if (adtractionHost || adtractionTracking || /adtraction/i.test(product.partner || '')) {
    return ADTRACTION_UNAVAILABLE_MESSAGE;
  }
  return dinTradgardProductIssue(url);
}
