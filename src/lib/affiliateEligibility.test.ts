import { describe, expect, it } from 'vitest';
import { affiliateProductIssue, safeAffiliateUrl, ADTRACTION_UNAVAILABLE_MESSAGE } from './affiliateEligibility';
import { DIN_TRADGARD_TRACKING_LINK } from './blogSponsoredOffer.mjs';

describe('site-specific affiliate eligibility', () => {
  it('preserves the existing Addrevenue link and ordinary HTTPS merchant links', () => {
    expect(affiliateProductIssue({ affiliate_url: DIN_TRADGARD_TRACKING_LINK, partner: 'Din Trädgård' })).toBeNull();
    expect(affiliateProductIssue({ affiliate_url: 'https://shop.example/fron', partner: null })).toBeNull();
  });

  it.each([
    { affiliate_url: 'https://at.adtraction.com/t/t?a=123&as=2068978800' },
    { affiliate_url: 'https://at.adtraction.com/t/t?a=123&as=2056181186' },
    { affiliate_url: 'https://adtr.co/example' },
    { affiliate_url: 'https://tracking.example/t/t?as=2068978800&a=123' },
    { affiliate_url: 'https://short.example/link', partner: 'Adtraction' },
  ])('does not publish Adtraction offers while this site is rejected: $affiliate_url', product => {
    expect(affiliateProductIssue(product)).toBe(ADTRACTION_UNAVAILABLE_MESSAGE);
  });

  it.each([
    'javascript:alert(1)', 'http://shop.example', '//shop.example',
    'https://user:password@shop.example', 'https://shop.example:444/path',
    'https://shop.example\\@other.example', 'https://shop.example/\npath', '',
  ])('rejects unsafe or ambiguous CTA URLs: %s', url => {
    expect(safeAffiliateUrl(url)).toBeNull();
    expect(affiliateProductIssue({ affiliate_url: url })).not.toBeNull();
  });
});
