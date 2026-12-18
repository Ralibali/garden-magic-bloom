import { expect, it } from 'vitest';
import { calendarStartingPoint } from '@/lib/calendarLink';
import { sowingMatrix } from '@/data/sowingMatrix';
import { SATIDER_PATH } from '@/lib/guideRoutes';
import { HOME_FAQS, HOME_SCHEMA } from '@/lib/homeContent';

it('öppnar pallkragens såplan med rädisor och behåller odlarens zon', () => {
  const item = HOME_FAQS.find(({ link }) => link?.href.includes('mall=pallkrage'))!;
  const url = new URL(item.link!.href, 'https://odlingsdagboken.com');
  expect(url.pathname).toBe(SATIDER_PATH);
  expect(url.searchParams.get('via')).toBe('startsidan');
  const { plan, showResult } = calendarStartingPoint(url.searchParams, url.hash, '5');
  expect(showResult).toBe(false);
  expect(plan.zone).toBe('5');
  expect(plan.method).toBe('Pallkrage');
  expect(plan.crops).toContain('Rädisa');
  expect(sowingMatrix.some(crop => crop.name === 'Rädisa')).toBe(true);
  expect(item.a).toMatch(/utan konto.*rädisor.*gratis konto.*skördeloggen/);
  const faq = HOME_SCHEMA.find(s => s['@type'] === 'FAQPage');
  expect(faq?.mainEntity).toContainEqual({
    '@type': 'Question', name: item.q,
    acceptedAnswer: { '@type': 'Answer', text: item.a },
  });
});
