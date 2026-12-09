import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PhotoAlbumEntry } from './photoAlbum';
import { createPhotoComparisonPng, exportPhotoComparison, photoComparisonModel, shareWasCancelled } from './photoComparisonShare';

const mocks = vi.hoisted(() => ({ native: vi.fn(), nativeShare: vi.fn() }));
vi.mock('@/lib/native', () => ({ isNativeApp: mocks.native }));
vi.mock('@/lib/nativeExport', () => ({ shareNativeFile: mocks.nativeShare }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const photo = (id: string, date: string, overrides: Partial<PhotoAlbumEntry> = {}): PhotoAlbumEntry => ({
  id, user_id: 'owner', taken_at: date, created_at: date + 'T12:00:00Z', caption: 'PRIVATE NOTE',
  bed_id: 'private-place', beds: { name: 'PRIVATE ADDRESS' }, sowing_id: 'tomato', sowings: { variety: 'Tomat' },
  my_plant_id: null, my_plants: null, analysis: null, analyzed_at: null,
  photo_url: 'private/storage/path', storage_path: 'private/storage/path', display_url: `https://private.test/${id}?token=SECRET`, ...overrides,
});
const first = photo('a', '2026-03-01'), second = photo('b', '2026-04-04');
const blob = new Blob(['png'], { type: 'image/png' });

beforeEach(() => {
  vi.clearAllMocks(); mocks.native.mockReturnValue(false); mocks.nativeShare.mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { canShare: vi.fn().mockReturnValue(false), share: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  URL.createObjectURL = vi.fn().mockReturnValue('blob:prepared-image');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('photo comparison privacy and identity', () => {
  it('requires two distinct photos from the current account and sorts their dates', () => {
    expect(() => photoComparisonModel(first, { ...second, user_id: 'other' }, 'owner')).toThrow('eget konto');
    expect(() => photoComparisonModel(first, second, '')).toThrow('eget konto');
    expect(() => photoComparisonModel(first, first, 'owner')).toThrow('två olika');
    const model = photoComparisonModel(second, first, 'owner');
    expect(model.photos.map(item => item.date)).toEqual(['2026-03-01', '2026-04-04']);
    expect(model.photos.map(item => item.label)).toEqual(['Före', 'Efter']);
    expect(model.days).toBe(34);
  });

  it('excludes notes, account and place; keeps plant names out unless explicitly selected', () => {
    const model = photoComparisonModel(first, second, 'owner');
    expect(model.subject).toBe('');
    expect(model.publicUrl).toBe('https://odlingsdagboken.com/sakalender?via=fotodagbok');
    expect(JSON.stringify({ ...model, photos: model.photos.map(({ date, label }) => ({ date, label })) })).not.toMatch(/PRIVATE|SECRET|private|owner|tomato|Tomat/);
    const named = photoComparisonModel(first, second, 'owner', true);
    expect(named.subject).toBe('Tomat');
    expect(named.publicUrl).toContain('/sakalender/tomat?');
  });

  it('does not present different plants or same-day images as before and after', () => {
    const different = photoComparisonModel(first, { ...second, sowing_id: 'other-tomato' }, 'owner', true);
    expect(different.related).toBe(false); expect(different.subject).toBe('');
    expect(different.photos.map(item => item.label)).toEqual(['Foto 1', 'Foto 2']);
    const sameDay = photoComparisonModel(first, { ...second, taken_at: first.taken_at }, 'owner');
    expect(sameDay.photos.map(item => item.label)).toEqual(['Foto 1', 'Foto 2']);
    expect(() => photoComparisonModel(first, { ...second, taken_at: '2026-02-31' }, 'owner')).toThrow('giltiga datum');
  });

  it('does not load or render any photo after the comparison was closed', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    const controller = new AbortController(); controller.abort();
    await expect(createPhotoComparisonPng(photoComparisonModel(first, second, 'owner'), controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('image sharing and fallback', () => {
  it('downloads a PNG when file sharing is unsupported and removes the temporary anchor', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(document.body.contains(this)).toBe(true);
      expect(this.download).toBe('min-odling-2026-03-01-2026-04-04.png');
    });
    await expect(exportPhotoComparison(blob, photoComparisonModel(first, second, 'owner'), 'share')).resolves.toBe('saved');
    expect(click).toHaveBeenCalledOnce(); expect(document.querySelector('a[download]')).toBeNull();
  });

  it('shares only the generated PNG and public link, and does not download on cancellation', async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error('Closed'), { name: 'AbortError' }));
    vi.stubGlobal('navigator', { canShare: () => true, share });
    await expect(exportPhotoComparison(blob, photoComparisonModel(first, second, 'owner'), 'share')).resolves.toBe('cancelled');
    const payload = share.mock.calls[0][0];
    expect(payload.files[0].type).toBe('image/png');
    expect(payload.text).toContain('https://odlingsdagboken.com/sakalender');
    expect(JSON.stringify(payload)).not.toMatch(/SECRET|PRIVATE|private.test/);
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
    expect(shareWasCancelled(new DOMException('Closed', 'AbortError'))).toBe(true);
  });

  it('uses the installed native exporter and treats native cancellation as a no-op', async () => {
    mocks.native.mockReturnValue(true); mocks.nativeShare.mockRejectedValue(new Error('Share canceled'));
    await expect(exportPhotoComparison(blob, photoComparisonModel(first, second, 'owner'), 'share')).resolves.toBe('cancelled');
    expect(mocks.nativeShare).toHaveBeenCalledWith(blob, expect.stringMatching(/\.png$/), expect.objectContaining({ dialogTitle: 'Spara eller dela din odlingsbild' }));
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });

  it('does not start an export after the account view has gone away', async () => {
    await expect(exportPhotoComparison(blob, photoComparisonModel(first, second, 'owner'), 'share', () => false)).resolves.toBe('cancelled');
    expect(mocks.nativeShare).not.toHaveBeenCalled(); expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });
});
