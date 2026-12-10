import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ native: false, from: vi.fn(), insert: vi.fn() }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => mocks.native }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: mocks.from } }));
import { logAffiliateClick } from './affiliateTracking';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.native = false;
  localStorage.clear();
  window.history.replaceState({}, '', '/blogg/test');
  mocks.from.mockReturnValue({ insert: mocks.insert });
  mocks.insert.mockResolvedValue({ error: null });
});

describe('affiliate click measurement', () => {
  it('never writes click events in the native app', async () => {
    mocks.native = true;
    localStorage.setItem('cookie-consent-ga4-v2', JSON.stringify({ version: 2, analytics: true, updatedAt: new Date().toISOString() }));
    await logAffiliateClick('product-1', 'gro-suggestion');
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it('does not write without valid analytics consent', async () => {
    await logAffiliateClick('product-1', 'gro-suggestion');
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('preserves the existing website event after valid consent', async () => {
    localStorage.setItem('cookie-consent-ga4-v2', JSON.stringify({ version: 2, analytics: true, updatedAt: new Date().toISOString() }));
    await logAffiliateClick('product-1', 'gro-suggestion');
    expect(mocks.from).toHaveBeenCalledExactlyOnceWith('click_events');
    expect(mocks.insert).toHaveBeenCalledExactlyOnceWith({
      event_name: 'affiliate_click',
      path: 'gro-suggestion/product-1',
      metadata: { product_id: 'product-1', placement: 'gro-suggestion' },
    });
  });

  it('honors declined consent and does not send private app activity', async () => {
    localStorage.setItem('cookie-consent-ga4-v2', JSON.stringify({ version: 2, analytics: false, updatedAt: new Date().toISOString() }));
    await logAffiliateClick('product-1', 'widget');
    localStorage.setItem('cookie-consent-ga4-v2', JSON.stringify({ version: 2, analytics: true, updatedAt: new Date().toISOString() }));
    window.history.replaceState({}, '', '/app/gro');
    await logAffiliateClick('product-1', 'gro-suggestion');
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('rejects free-form text or URLs as click dimensions', async () => {
    localStorage.setItem('cookie-consent-ga4-v2', JSON.stringify({ version: 2, analytics: true, updatedAt: new Date().toISOString() }));
    await logAffiliateClick('somebody@example.com', 'widget');
    await logAffiliateClick('product-1', 'https://example.com?token=secret');
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
