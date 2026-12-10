import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Cultivation, CultivationSources } from '@/lib/cultivations';
import { buildPlantCareProfile } from '@/lib/plantCareIntelligence';
import { dashboardCultivationPhotos, dashboardCultivationStep } from '@/lib/dashboardCultivations';

const mocks = vi.hoisted(() => ({ photo: vi.fn() }));
vi.mock('@/lib/diaryApi', () => ({ getDiaryPhotoUrl: mocks.photo }));
vi.mock('@/lib/analytics', () => ({ recordProductActivity: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import DashboardCultivations from '@/components/dashboard/DashboardCultivations';

const today = '2026-05-20';
function sowing(id = 's1', patch: Partial<Cultivation> = {}): Cultivation {
  return {
    id: `sowing:${id}`, source: 'sowing', name: 'Sungold', subtitle: 'Sådd & odling', placeId: 'bed:b1', place: 'Växthuset',
    status: 'growing', stage: 'Sådd', reasons: [], dueReminders: [], upcomingReminders: [], photoCount: 0, harvestedGrams: 0, lastActivity: '2026-05-01',
    sowing: { id, variety: 'Sungold', bed_id: 'b1', sow_date: '2026-05-01', status: 'sown', plant_kind: 'edible' } as Cultivation['sowing'],
    ...patch,
  };
}
function photo(id: string, date: string, patch: Partial<CultivationSources['photos'][number]> = {}): CultivationSources['photos'][number] {
  return { id, user_id: 'gardener', photo_url: `gardener/${id}.jpg`, taken_at: date, sowing_id: 's1', caption: id, ...patch } as CultivationSources['photos'][number];
}
function Destination() {
  const location = useLocation();
  return <pre data-testid="destination">{JSON.stringify({ path: location.pathname, state: location.state })}</pre>;
}
function show(items: Cultivation[], photos: CultivationSources['photos'] = [], accountId = 'gardener') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/app']}><Routes>
    <Route path="/app" element={<DashboardCultivations key={accountId} accountId={accountId} items={items} photos={photos} today={today} plantOnly={false} loading={false} error={false} retry={vi.fn()} />} />
    <Route path="*" element={<Destination />} />
  </Routes></MemoryRouter></QueryClientProvider>);
}
beforeEach(() => { vi.clearAllMocks(); mocks.photo.mockImplementation((path: string) => Promise.resolve(`https://photos.example/${path}`)); });
afterEach(cleanup);

describe('personal dashboard cultivation photos', () => {
  it('only pairs distinct, past photos of the same cultivation and account in chronological order', () => {
    const photos = [
      photo('newest', '2026-05-19'), photo('first', '2026-04-28'), photo('middle', '2026-05-06'),
      photo('other-plant', '2026-05-20', { sowing_id: 's2' }), photo('other-account', '2026-05-20', { user_id: 'other' }),
      photo('future', '2026-05-21'), photo('invalid', '2026-02-31'),
      photo('duplicate-upload', '2026-05-20', { photo_url: 'gardener/first.jpg' }),
    ];
    const result = dashboardCultivationPhotos(sowing(), photos, 'gardener', today);
    expect(result.photos.map(row => row.id)).toEqual(['first', 'newest']);
    expect(result.daysApart).toBe(21);
    expect(dashboardCultivationPhotos(sowing(), photos, undefined, today).photos).toEqual([]);
  });

  it('uses the gardener’s actual photos and dates, without inventing a comparison when only one exists', async () => {
    show([sowing()], [photo('Mitt första tomatfoto', '2026-04-28')]);
    expect(await screen.findByAltText('Mitt första tomatfoto')).toHaveAttribute('src', 'https://photos.example/gardener/Mitt första tomatfoto.jpg');
    expect(screen.getByText('Ditt foto')).toBeVisible();
    expect(screen.getByText('28 apr.')).toBeVisible();
    expect(screen.queryByText('Senaste fotot')).not.toBeInTheDocument();
    expect(screen.queryByText(/dagar mellan fotona/)).not.toBeInTheDocument();
  });

  it('does not request another account’s photo even when it appears among the supplied records', () => {
    show([sowing()], [photo('private', '2026-05-01', { user_id: 'other' })]);
    expect(mocks.photo).not.toHaveBeenCalled();
    expect(screen.getByText('Spara första fotot och följ förändringen.')).toBeVisible();
  });

  it('fetches a fresh image URL after a failed photo reconnects', async () => {
    mocks.photo.mockResolvedValueOnce('https://photos.example/expired').mockResolvedValueOnce('https://photos.example/refreshed');
    show([sowing()], [photo('Mitt tomatfoto', '2026-04-28')]);
    fireEvent.error(await screen.findByAltText('Mitt tomatfoto'));
    expect(screen.getByRole('button', { name: /Hämta fotot av Sungold/ })).toBeVisible();
    fireEvent(window, new Event('online'));
    expect(await screen.findByAltText('Mitt tomatfoto')).toHaveAttribute('src', 'https://photos.example/refreshed');
  });

  it('prefills a photo upload with the exact sowing, place and source account', async () => {
    show([sowing()]);
    fireEvent.click(screen.getByRole('button', { name: 'Lägg till foto på Sungold' }));
    expect(JSON.parse((await screen.findByTestId('destination')).textContent!)).toEqual({
      path: '/app/photos', state: { sourceAccountId: 'gardener', openUpload: true, filterSowing: 's1', prefill: { sowing_id: 's1', bed_id: 'b1' } },
    });
  });
});

describe('next relevant cultivation action', () => {
  it('puts the oldest outstanding saved reminder before an inferred care suggestion', () => {
    const item = sowing('s1', {
      reasons: [{ title: 'Ett beräknat råd', detail: 'Uppskattning', href: '/app/sowings', inferred: true }],
      dueReminders: [
        { id: 'later', title: 'Bind upp', date: today, type: 'other', done: false },
        { id: 'earlier', title: 'Kontrollera stödet', date: '2026-05-18', type: 'other', done: false },
      ],
    });
    expect(dashboardCultivationStep(item, today)).toMatchObject({ title: 'Kontrollera stödet', action: 'reminder' });
  });

  it('opens the existing sowing without creating a duplicate or losing its identity', async () => {
    show([sowing()]);
    fireEvent.click(screen.getByRole('button', { name: 'Öppna sådden Sungold' }));
    expect(JSON.parse((await screen.findByTestId('destination')).textContent!)).toEqual({ path: '/app/sowings', state: { sourceAccountId: 'gardener', sowingId: 's1' } });
  });

  it('opens the existing soil and plant check directly, without marking a check as done', async () => {
    const plant = { id: 'p1', custom_name: 'Basilikan', user_id: 'gardener' } as NonNullable<Cultivation['plant']>;
    const profile = buildPlantCareProfile(plant, [], new Date(`${today}T12:00:00`));
    const item = sowing('p1', { id: 'plant:p1', source: 'plant', sowing: undefined, plant, profile, name: 'Basilikan', reasons: [{ title: 'Gör en första jordkontroll', detail: 'Lär känna jorden', href: '/app/my-plants', inferred: true }] });
    show([item]);
    fireEvent.click(await screen.findByRole('button', { name: 'Kolla Basilikan' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Hur mår Basilikan?');
    expect(within(dialog).getByText('1. Hur känns jorden?')).toBeVisible();
    expect(within(dialog).getByText('2. Hur ser växten ut?')).toBeVisible();
  });

  it('filters by place before limiting the preview to three cultivations', () => {
    show([sowing('s1'), sowing('s2'), sowing('s3'), sowing('s4', { name: 'Chili', placeId: 'bed:b2', place: 'Balkongen' })]);
    expect(screen.queryByRole('heading', { name: 'Chili' })).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('group', { name: 'Filtrera egna odlingar efter plats' })).getByRole('button', { name: 'Balkongen' }));
    expect(screen.getByRole('heading', { name: 'Chili' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Sungold' })).not.toBeInTheDocument();
  });

  it('presents a future sowing as a plan and a care interval as an estimate', () => {
    const planned = sowing('s1', { status: 'planned', sowing: { ...sowing().sowing!, sow_date: '2026-05-25' } });
    expect(dashboardCultivationStep(planned, today)).toMatchObject({ title: 'Sådd planerad 25 maj', action: 'sowing' });
    const plant = { id: 'p1', user_id: 'gardener' } as NonNullable<Cultivation['plant']>;
    const profile = { ...buildPlantCareProfile(plant, [], new Date(`${today}T12:00:00`)), daysUntilWater: 2 };
    const step = dashboardCultivationStep(sowing('p1', { plant, profile, sowing: undefined }), today);
    expect(step.title).toBe('Nästa jordkontroll om 2 dagar');
    expect(step.context).toContain('Uppskattning');
  });
});
