import { describe, expect, it } from 'vitest';
import { isBlogAffiliateLink } from './blogAffiliateLinks.mjs';

describe('article affiliate link classification', () => {
  it.each([
    'https://at.adtraction.com/t/t?a=123&as=456&t=2',
    'HTTPS://at.adtraction.com/t/t?a=123&as=456&t=2',
    'https://track.adtraction.com/t/t?a=123&as=456',
    'https://adtr.co/wyVwvz?epi=guide',
    'https://www.awin1.com/awclick.php?mid=1234&id=9999',
    'http://www.awin1.com/cread.php?awinmid=1234&awinaffid=9999',
    'https://awin1.com/pclick.php?p=3455893129&a=45628&m=6767',
    'https://clk.tradedoubler.com/click?p=12345&a=12345',
    'http://www.clk.tradedoubler.com/click?a(11111)p(15603)',
    'https://addrevenue.io/t?a=985743&c=3467735',
    '//at.adtraction.com/t/t?a=123&as=456',
  ])('recognizes an existing tracking endpoint: %s', href => {
    expect(isBlogAffiliateLink(href)).toBe(true);
  });

  it.each([
    '/blogg/kop-froer-hos-din-partner',
    '/blogg/guide?url=https://at.adtraction.com/t/t',
    'https://www.rhs.org.uk/partners',
    'https://help.adtraction.com/en/articles/1563109-get-started-with-epi',
    'https://www.adtraction.com/partner-sign-up/',
    'https://www.awin1.com/',
    'https://www.awin.com/gb/publishers',
    'https://dev.tradedoubler.com/crossdevice/publisher/',
    'https://addrevenue.io/en/products',
    'https://at.adtraction.com.example.org/t/t?a=123&as=456',
    'https://www.awin1.com@external.example/cread.php?awinmid=1234&awinaffid=9999',
    'https://external.example/?next=https://addrevenue.io/t?a=985743&c=3467735',
    'https://at.adtraction.com/t/t/help',
    'https:at.adtraction.com/t/t?a=123&as=456',
    'https:/at.adtraction.com/t/t?a=123&as=456',
    'https://at.adtraction.com:8443/t/t?a=123&as=456',
    'https://user:password@at.adtraction.com/t/t?a=123&as=456',
    'https://at.adtraction.com/\\t/t?a=123&as=456',
    'https://at.adtraction.com/\nt/t?a=123&as=456',
    'javascript:https://at.adtraction.com/t/t',
    'data:text/html,https://at.adtraction.com/t/t',
    'not a URL',
  ])('does not infer sponsorship from unrelated or deceptive URLs: %s', href => {
    expect(isBlogAffiliateLink(href)).toBe(false);
  });
});
