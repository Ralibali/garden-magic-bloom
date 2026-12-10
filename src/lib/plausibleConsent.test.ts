import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => vi.fn(() => false));
vi.mock('@/lib/native', () => ({ isNativeApp: native }));
let runtime: typeof import('./ga4Runtime');
let tracker: typeof import('./plausible');
const originalPush = history.pushState;
const originalReplace = history.replaceState;
const events = () => (window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer
  .map(row => Array.from(row)).filter(row => row[0] === 'event' && row[1] !== 'page_view');
const trackFirst = () => tracker.trackOnce('First Cultivation Logged', { cultivation_type: 'direct' }, 'first_cultivation:PRIVATE_ACCOUNT');

beforeEach(async () => {
  vi.resetModules();
  native.mockReturnValue(false);
  history.pushState = originalPush;
  history.replaceState = originalReplace;
  history.replaceState({}, '', '/app/sowings');
  document.head.querySelectorAll('script').forEach(el => el.remove());
  localStorage.clear();
  delete (window as unknown as { gtag?: unknown }).gtag;
  (window as unknown as { dataLayer: unknown[] }).dataLayer = [];
  runtime = await import('./ga4Runtime');
  tracker = await import('./plausible');
});
afterEach(() => { history.pushState = originalPush; history.replaceState = originalReplace; });

function initialize(hosts = [location.hostname]) {
  runtime.initGa4({ measurementId: 'G-TEST123456', hosts, excluded: ['/app/admin', '/admin'], consentKey: 'once-test' });
}

describe('once-only measurement follows consent and environment', () => {
  it('does not create measurement state before consent or replay discarded events', () => {
    initialize();
    trackFirst();
    expect(events()).toEqual([]);
    expect(localStorage.length).toBe(0);
    runtime.setAnalyticsConsent(true);
    expect(events()).toEqual([]);
  });

  it('deduplicates a permitted value event without sending the local dedupe key', () => {
    initialize();
    runtime.setAnalyticsConsent(true);
    trackFirst();
    trackFirst();
    expect(events().map(row => row[1])).toEqual(['first_cultivation_logged']);
    expect(JSON.stringify(events())).not.toContain('PRIVATE_ACCOUNT');
  });

  it('creates no marker after withdrawal, in admin, in native or on a preview host', () => {
    initialize();
    runtime.setAnalyticsConsent(true);
    runtime.setAnalyticsConsent(false);
    trackFirst();
    expect(localStorage.length).toBe(0);
    runtime.setAnalyticsConsent(true);
    history.pushState({}, '', '/app/admin');
    trackFirst();
    history.pushState({}, '', '/app/sowings');
    native.mockReturnValue(true);
    trackFirst();
    expect(localStorage.length).toBe(0);
    expect(events()).toEqual([]);
  });

  it('does not create a marker before setup or outside the production hosts', () => {
    trackFirst();
    expect(localStorage.length).toBe(0);
    initialize(['production.example']);
    runtime.setAnalyticsConsent(true);
    trackFirst();
    expect(localStorage.length).toBe(0);
    expect(events()).toEqual([]);
  });
});
