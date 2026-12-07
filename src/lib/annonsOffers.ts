import { DIN_TRADGARD_TRACKING_LINK } from './blogSponsoredOffer.mjs';

/** Disclosed Addrevenue offer for Odlingsdagboken /odlingskalender/maj only. Copy is verbatim READY 2026-09-02. */
export const DIN_TRADGARD_MAJ_ANNONS = {
  route: '/odlingskalender/maj',
  href: DIN_TRADGARD_TRACKING_LINK,
  disclosure: 'Annons',
  disclosureLine: 'Affiliatelänkar till Din trädgård.',
  linkText: 'Nät, stöd och redskap i maj',
  floor: 'Annons. Länkarna går till Din trädgård och är affiliatelänkar. Odlingsdagboken kan få ersättning om du gör ett köp — utan extra kostnad för dig.',
  rel: 'sponsored noopener noreferrer',
} as const;

export function isDinTradgardMajRoute(pathname: string): boolean {
  const path = String(pathname || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  return path === DIN_TRADGARD_MAJ_ANNONS.route;
}
