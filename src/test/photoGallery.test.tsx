import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PhotoGallery } from '@/components/photos/PhotoGallery';
import type { PhotoAlbumEntry } from '@/lib/photoAlbum';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

function photo(id: string, caption: string, day: string, sowing: string): PhotoAlbumEntry {
  return { id, caption, user_id: 'grower', taken_at: day, created_at: day + 'T12:00:00Z',
    bed_id: 'A', beds: { name: 'Pallkragen' }, sowing_id: sowing, sowings: { variety: 'Sungold' },
    my_plant_id: null, my_plants: null, photo_url: `grower/${id}`, display_url: `https://example.test/${id}`,
    storage_path: null, analysis: null, analyzed_at: null };
}
const seedling = photo('1', 'Första bladen', '2025-04-01', 'first');
const buds = photo('2', 'Knoppar', '2025-05-10', 'first');
const fruit = photo('3', 'Första frukten', '2025-06-02', 'first');
const seedlingNextYear = photo('4', 'Nästa säsong', '2026-04-01', 'second');
const photos = [seedlingNextYear, fruit, buds, seedling];

function Gallery({ upload = vi.fn() }: { upload?: (photo?: PhotoAlbumEntry) => void }) {
  const [subject, setSubject] = useState('');
  const [bed, setBed] = useState('');
  const sowings = [seedling, seedlingNextYear].map(row => ({ id: row.sowing_id!, variety: 'Sungold', sow_date: row.taken_at, bed_id: 'A', plant_kind: 'edible', status: 'growing' }));
  return <PhotoGallery accountId="grower" photos={photos} plants={[]} sowings={sowings} subject={subject} onSubject={setSubject} bed={bed} onBed={setBed} onUpload={upload} onOpen={() => {}} onRetry={() => {}} />;
}

describe('Fotodagboken', () => {
  it('changes either side independently and keeps the dates and captions with their original photos when swapped', () => {
    render(<Gallery />);
    const left = () => within(screen.getByRole('article', { name: 'Jämförelse, vänster' }));
    const right = () => within(screen.getByRole('article', { name: 'Jämförelse, höger' }));
    expect(left().getByText('Första bladen')).toBeInTheDocument();
    expect(right().getByText('Första frukten')).toBeInTheDocument();
    const galleryCard = screen.getByRole('region', { name: 'Dina foton' });
    const budsCard = within(galleryCard).getByText('Knoppar').closest('article')!;
    fireEvent.click(within(budsCard).getByRole('button', { name: 'Välj till vänster' }));
    expect(left().getByText('Knoppar')).toBeInTheDocument();
    expect(screen.getByText('23 dagar mellan fotona')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Byt plats' }));
    expect(right().getByText('Före')).toBeInTheDocument();
    expect(right().getByText('10 maj 2025')).toBeInTheDocument();
    expect(left().getByText('Första frukten')).toBeInTheDocument();
  });

  it('distinguishes successive sowings of the same variety and follows the filtered photo', () => {
    const upload = vi.fn();
    render(<Gallery upload={upload} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sungold · 1 april 2026' }));
    expect(screen.queryByText('Jämför utveckling')).not.toBeInTheDocument();
    expect(screen.getByText('1 av 4 foton')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lägg till nästa foto' }));
    expect(upload).toHaveBeenCalledWith(seedlingNextYear);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'något annat' } });
    expect(screen.getByText('Inga foton matchar ditt urval')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Rensa filter' }));
    expect(screen.getByText('4 av 4 foton')).toBeInTheDocument();
  });
});
