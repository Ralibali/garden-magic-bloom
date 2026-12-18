import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import SowingDirectory from '@/components/SowingDirectory';
import * as guide from '@/lib/sowingGuide';
import { indexPageMarkup } from '../../scripts/sowing-guide-pages.mjs';

// The generator receives the same guide module as React, without bundling it in jsdom.
vi.mock('esbuild', () => ({ build: vi.fn() }));

it('skiljer på kalender utan konto och egen sådd i HTML och React', () => {
  const page = new DOMParser().parseFromString(indexPageMarkup(guide, 2027), 'text/html');
  const { container } = render(
    <MemoryRouter><SowingDirectory zone={3} setZone={() => {}} /></MemoryRouter>,
  );

  for (const root of [page.body, container]) {
    expect(root.textContent).toContain('Inget konto behövs');
    expect(root.querySelector('a[href$=".ics"]')).toBeTruthy();
    const diary = Array.from(root.querySelectorAll('h2'))
      .find(h => h.textContent === guide.SOWING_DIARY_INTRO.title)?.closest('section');
    expect(diary?.textContent).toContain('dagen du sådde');
    expect(diary?.textContent).toContain('tre bäddar och totalt tio sådder');
    expect(diary?.querySelector('a[href="/sakalender/tomat"]')).toBeTruthy();
    expect(diary?.querySelector('a[href="/priser"]')).toBeTruthy();
  }
});
