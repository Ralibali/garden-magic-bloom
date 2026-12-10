# Google Analytics 4

Current provider: Google Analytics 4. This replaces the previous Plausible integration.

- Measurement ID: `G-E4PGQ6WJVZ`.
- Production hosts: odlingsdagboken.com, www.odlingsdagboken.com.
- Consent storage key: `cookie-consent-ga4-v2`.
- No GA4 library or events before analytics consent. Refused events are not buffered or replayed.
- SPA pageviews are sent exactly once by `ga4Runtime.ts`. Enhanced measurement is disabled in the GA4 web stream.
- Existing business-event helpers keep their public names for compatibility; the transport converts event names to lower_snake_case (for example `Form Submitted` → `form_submitted`).
- Private routes, query strings, fragments, personal identifiers and unsafe event properties are filtered. Download tracking sends the file extension only.
- Google Signals and advertising personalization are disabled for GA4. Existing Ads conversion code, where present, has its own marketing consent.
- A persistent Cookieinställningar button allows visitors to change or withdraw their choice.
- Old Plausible setup documents are historical; do not reinstall that tracker or re-enable automatic GA4 pageviews on top of this transport.

Reference: [Google SPA measurement](https://developers.google.com/analytics/devguides/collection/ga4/single-page-applications), [Google cookie reference](https://support.google.com/analytics/answer/11397207).

Validation: production build plus existing event-helper tests and common runtime tests where a browser test environment is available. The common runtime tests cover consent, single SPA pageviews, URL/parameter redaction, withdrawal and callback fallback. Live delivery is verified separately after publication.

## Product activation and useful return visits

Measure completed user actions, not a demonstration, a click or an opened editor:

| GA4 event | Confirmed action |
| --- | --- |
| `sowing_created` | A new sowing was saved. |
| `diary_note_created` | A new diary note was saved. |
| `garden_photo_uploaded` | Photo storage and a new photo record were saved. |
| `harvest_created` | A new harvest was saved. |

The new diary/photo events carry no properties: no note, caption, photo, file name, crop, record ID or account ID. They use the existing typed, consent-gated GA4 transport. They fire after a successful insert returns a row. A failed operation, edit, missing confirmation or reconciliation of an existing duplicate does not create a new activation event. A lost initial response may therefore undercount a save; retries must not overcount it. Native apps are excluded from browser analytics.

For a web activation funnel, compare `signup_completed` and `onboarding_completed` with the first observed value event above. Report the first observed event in the selected consented cohort, not a lifetime first action: older users, another browser, refused consent and blocked analytics limit what can be observed. The existing `first_cultivation_logged` event remains a browser-deduplicated signal, not an authoritative account counter. Its marker is now written only when the GA4 environment is configured and analytics consent permits delivery.

For useful return, build a GA4 cohort of users with a value event and check for another value event on a later calendar day (for example within 7 or 28 days). Keep this separate from session retention and total account retention. No new identifier or local return-visit tracker is needed. A demo step event (`product_demo_step_viewed`) belongs to the public engagement funnel and must never emit a value event or call a real save API.

Validation for these additions: `gardenActivation.analytics.test.ts` covers confirmed persistence, failure, edits/retries, account changes, native exclusion, absent consent, revocation during a save and payload redaction. `plausibleConsent.test.ts` covers once-only markers and consent/environment gating. These tests verify event construction; GA4 receipt and reports require separate production verification.
