import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultPhotoPair, getPhotoAlbum, orderPhotoPair, photoDayDistance, photoSubject, sharedPhotoSubject, type PhotoAlbumEntry } from '@/lib/photoAlbum';

const db = vi.hoisted(() => ({
  from: vi.fn(), select: vi.fn(), eq: vi.fn(), order: vi.fn(), range: vi.fn(),
  storage: { from: vi.fn(), createSignedUrls: vi.fn() },
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: db }));

function photo(id: string, day: string, fields: Partial<PhotoAlbumEntry> = {}): PhotoAlbumEntry {
  return {
    id, taken_at: day, created_at: day + 'T12:00:00Z', user_id: 'anna',
    caption: null, photo_url: 'anna/' + id + '.jpg', display_url: 'https://bilder.test/' + id,
    storage_path: null, bed_id: null, my_plant_id: null, sowing_id: null,
    analysis: null, analyzed_at: null, beds: null, my_plants: null, sowings: null,
    ...fields,
  };
}

describe('fotojämförelser', () => {
  it('pairs the latest photograph of a subject with the earliest photograph of that same subject', () => {
    const basil = { sowing_id: 'basil', sowings: { variety: 'Basilika' } };
    const first = photo('1', '2025-03-29', basil);
    const latest = photo('2', '2025-03-31', basil);
    const other = photo('3', '2026-01-01', { ...basil, sowing_id: 'another-basil' });
    expect(defaultPhotoPair([other, latest, first])).toEqual([first, latest]);
    expect(sharedPhotoSubject(first, other)).toBe('');
    expect(sharedPhotoSubject(first, latest)).toBe('Basilika');
    expect(photoDayDistance(latest.taken_at, first.taken_at)).toBe(2);
  });

  it('matches a houseplant even if the photo also has a sowing and uses its actual plant name', () => {
    const plant = { my_plant_id: 'a', my_plants: { custom_name: null, plants: { name_sv: 'Flasklilja' } } };
    const first = photo('1', '2025-02-01', plant);
    const second = photo('2', '2026-01-01', { ...plant, sowing_id: 'b', sowings: { variety: 'Gurka' } });
    const other = photo('3', '2026-02-01');
    expect(defaultPhotoPair([other, second, first])).toEqual([first, second]);
    expect(sharedPhotoSubject(first, second)).toBe('Flasklilja');
    expect(photoSubject(second)).toBe('Gurka');
  });

  it('orders manual choices, handles photos on the same day and requires two distinct viewable photos', () => {
    const a = photo('a', '2026-05-01');
    const b = photo('b', '2026-05-01');
    const missing = photo('c', '2026-05-02', { display_url: '' });
    expect(orderPhotoPair(b, a)).toEqual([a, b]);
    expect(defaultPhotoPair([b, a, missing])).toEqual([a, b]);
    expect(defaultPhotoPair([a, a, missing])).toBeNull();
    expect(defaultPhotoPair([])).toBeNull();
    expect(photoDayDistance(a.taken_at, b.taken_at)).toBe(0);
  });
});

describe('hämta fotoalbum', () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://garden.test');
    for (const mock of [db.from, db.select, db.eq, db.order]) mock.mockReturnValue(db);
    db.storage.from.mockReturnValue(db.storage);
    db.storage.createSignedUrls.mockImplementation(async (paths: string[]) => ({
      data: paths.map(path => ({ path, signedUrl: 'https://signed.test/' + path })), error: null,
    }));
  });

  it('reads every page for the signed-in account and signs private images in batches', async () => {
    const rows = Array.from({ length: 504 }, (_, i) => photo(String(i), '2026-06-01'));
    db.range.mockImplementation(async (start, end) => ({ data: rows.slice(start, end + 1), error: null }));
    const album = await getPhotoAlbum('anna');
    expect(db.eq).toHaveBeenCalledWith('user_id', 'anna');
    expect(db.range.mock.calls).toEqual([[0, 499], [500, 999]]);
    expect(db.storage.createSignedUrls.mock.calls.map(([paths]) => paths.length)).toEqual([100, 100, 100, 100, 100, 4]);
    expect(album).toHaveLength(504);
    expect(album[503].display_url).toBe('https://signed.test/anna/503.jpg');
  });

  it('renews legacy bucket URLs, keeps external URLs and leaves a missing photo available for retry', async () => {
    const rows = [
      photo('a', '2026-06-01', { photo_url: 'https://garden.test/storage/v1/object/public/plant-photos/anna/early.jpg' }),
      photo('b', '2026-06-01', { photo_url: 'http://earlier.test/garden.jpg' }),
      photo('c', '2026-06-01', { photo_url: 'anna/missing.jpg' }),
      photo('d', '2026-06-01', { photo_url: 'anna/early.jpg' }),
    ];
    db.range.mockResolvedValue({ data: rows, error: null });
    db.storage.createSignedUrls.mockResolvedValue({
      data: [{ path: 'anna/missing.jpg', error: 'not found' }, { path: 'anna/early.jpg', signedUrl: 'https://renewed.test/image' }], error: null,
    });
    const album = await getPhotoAlbum('anna');
    expect(db.storage.createSignedUrls).toHaveBeenCalledWith(['anna/early.jpg', 'anna/missing.jpg'], 3600);
    expect(album.map(row => row.display_url)).toEqual(['https://renewed.test/image', 'http://earlier.test/garden.jpg', '', 'https://renewed.test/image']);
    expect(album[1].storage_path).toBeNull();
    expect(album[0].storage_path).toBe('anna/early.jpg');
  });

  it('distinguishes an empty album from a query or signing failure', async () => {
    await expect(getPhotoAlbum('')).rejects.toThrow('Logga in');
    expect(db.from).not.toHaveBeenCalled();
    db.range.mockResolvedValueOnce({ data: [], error: null });
    await expect(getPhotoAlbum('anna')).resolves.toEqual([]);
    db.range.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
    await expect(getPhotoAlbum('anna')).rejects.toThrow('offline');
    db.range.mockResolvedValueOnce({ data: [photo('a', '2026-06-01')], error: null });
    db.storage.createSignedUrls.mockResolvedValueOnce({ data: null, error: { message: 'storage unavailable' } });
    await expect(getPhotoAlbum('anna')).rejects.toThrow('Försök igen');
  });
});
