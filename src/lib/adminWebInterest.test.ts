import { describe, expect, it } from 'vitest';
import { summarizePublicWebInterest } from './adminWebInterest';

describe('observed public web interest', () => {
  it('counts privacy-preserving CTA events without inferring account creation or purchases', () => {
    const views = [
      { session_id: 'a', path: '/' },
      { session_id: 'a', path: '/login' },
      { session_id: 'a', path: '/login' },
      { session_id: 'b', path: '/sakalender' },
    ];
    const clicks = [
      { event_name: 'cta_click', element_text: null },
      { event_name: 'cta_click', element_text: null },
      { event_name: 'cta_click', element_text: 'Historisk knapptext' },
      { event_name: 'nav_click', element_text: 'Skapa konto' },
    ];

    expect(summarizePublicWebInterest(views, clicks)).toEqual({
      pageViews: 4,
      sessions: 2,
      loginPageViews: 2,
      ctaClicks: 3,
    });
  });

  it('does not turn a missing session ID into an additional observed visitor', () => {
    expect(summarizePublicWebInterest([
      { path: '/login', session_id: null },
      { path: '/login', session_id: '' },
      { path: '/', session_id: ' ' },
      { path: '/' },
    ], [])).toEqual({ pageViews: 4, sessions: 0, loginPageViews: 2, ctaClicks: 0 });
  });

  it('returns only observed web metrics when there is no data', () => {
    expect(summarizePublicWebInterest([], [])).toEqual({
      pageViews: 0,
      sessions: 0,
      loginPageViews: 0,
      ctaClicks: 0,
    });
  });
});
