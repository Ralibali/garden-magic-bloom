type PublicPageView = { session_id?: string | null; path?: string | null };
type PublicClick = { event_name?: string | null };

/** Observed public-web traffic, without inferring registration, purchases or app activity. */
export function summarizePublicWebInterest(
  pageViews: readonly PublicPageView[],
  clickEvents: readonly PublicClick[],
) {
  const sessions = new Set(
    pageViews.flatMap((view) => typeof view.session_id === 'string' && view.session_id.trim() ? [view.session_id] : []),
  );

  return {
    pageViews: pageViews.length,
    sessions: sessions.size,
    loginPageViews: pageViews.filter((view) => view.path === '/login').length,
    ctaClicks: clickEvents.filter((event) => event.event_name === 'cta_click').length,
  };
}
