import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'gardener' } }) }));
vi.mock('@/hooks/useAchievementCelebration', () => ({ useAchievementCelebration: () => undefined }));
vi.mock('@/components/AppSidebar', () => ({ AppSidebar: () => null }));
vi.mock('@/components/MobileNav', () => ({ MobileNav: () => null }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }) }) },
}));
vi.mock('@/lib/api', () => ({ api: { getBeds: async () => [], getSowings: async () => [] } }));
vi.mock('@/lib/diaryApi', () => ({ getDiary: async () => [], getDiaryPhotoUrl: vi.fn(), saveDiaryNote: vi.fn(), deleteDiaryNote: vi.fn() }));
vi.mock('@/lib/photoAlbum', async (original) => ({ ...(await original<typeof import('@/lib/photoAlbum')>()), getPhotoAlbum: async () => [] }));

import AppLayout from '@/components/AppLayout';
import PhotoDiary from '@/pages/PhotoDiary';
import Timeline from '@/pages/Timeline';

const built = vi.fn();
const removed = vi.fn();
function Probe() {
  useEffect(() => { built(); return removed; }, []);
  return <h1>Ny sida</h1>;
}

/** Samma länkar och besked som på startsidan. */
function Start() {
  return <>
    <Link to="/app/timeline" state={{ openEditor: true, sourceAccountId: 'gardener' }}>Skriv i dagboken</Link>
    <Link to="/app/photos" state={{ openUpload: true }}>Lägg till foto</Link>
    <Link to="/app/probe">Annan sida</Link>
  </>;
}

function open(link: string) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/app']}>
        <Routes>
          <Route path="/app" element={<AppLayout />}>
            <Route index element={<Start />} />
            <Route path="timeline" element={<Timeline />} />
            <Route path="photos" element={<PhotoDiary />} />
            <Route path="probe" element={<Probe />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('link', { name: link }));
}

/** Längre än sidans toning, så att ett sidbyte i två steg hinner bli klart. */
const pageSwitchDone = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 600); }));

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  vi.stubGlobal('scrollTo', vi.fn());
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('sidbyte i appens layout', () => {
  it('bygger upp den nya sidan en enda gång', async () => {
    open('Annan sida');
    await pageSwitchDone();
    expect(built).toHaveBeenCalledTimes(1);
    expect(removed).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Ny sida' })).toBeVisible());
  });

  it.each([
    ['Skriv i dagboken', 'En ny sida i dagboken'],
    ['Lägg till foto', 'Lägg till foto'],
  ])('låter rutan stå kvar efter "%s"', async (link, title) => {
    open(link);
    expect(await screen.findByRole('dialog', { name: title })).toBeInTheDocument();
    await pageSwitchDone();
    const dialog = screen.getByRole('dialog', { name: title });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });
});
