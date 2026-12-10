import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { preparePhotoUpload, savePhotoUpload } from '@/lib/photoUpload';

const api = vi.hoisted(() => ({
  auth: { getUser: vi.fn() },
  from: vi.fn(), insert: vi.fn(), update: vi.fn(), select: vi.fn(), eq: vi.fn(), single: vi.fn(), maybeSingle: vi.fn(),
  storage: { from: vi.fn(), upload: vi.fn(), download: vi.fn(), remove: vi.fn() },
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: api }));

const details = { caption: 'Bladen', taken_at: '2026-05-05', my_plant_id: 'plant', sowing_id: null, bed_id: null };
const offline = { message: 'offline', code: '' };
const duplicate = { message: 'duplicate id', code: '23505' };
const rejected = { message: 'unknown bed', code: '23503' };
const account = 'anna';
function prepare() {
  return preparePhotoUpload(account, new NodeFile(['green'], 'garden.jpg', { type: 'image/jpeg' }) as unknown as File);
}

describe('retry a photo upload', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.auth.getUser.mockResolvedValue({ data: { user: { id: account } }, error: null });
    for (const mock of [api.from, api.select, api.eq, api.insert, api.update]) mock.mockReturnValue(api);
    api.storage.from.mockReturnValue(api.storage);
    api.storage.upload.mockResolvedValue({ error: null });
    api.storage.remove.mockResolvedValue({ error: null });
  });

  it('reuses an object written before a lost storage response and never overwrites it', async () => {
    const attempt = prepare();
    api.storage.upload.mockResolvedValueOnce({ error: offline }).mockResolvedValueOnce({ error: { message: 'object already exists' } });
    api.storage.download.mockResolvedValueOnce({ error: offline }).mockResolvedValueOnce({ data: new NodeBlob(['green']) });
    api.single.mockResolvedValueOnce({ data: { id: attempt.id } });
    await expect(savePhotoUpload(attempt, details)).rejects.toEqual(offline);
    await expect(savePhotoUpload(attempt, details)).resolves.toEqual({ id: attempt.id });
    expect(api.storage.upload.mock.calls.map(([path, , options]) => [path, options.upsert])).toEqual([[attempt.path, false], [attempt.path, false]]);
    expect(api.insert).toHaveBeenCalledExactlyOnceWith({ ...details, id: attempt.id, user_id: account, photo_url: attempt.path });
  });

  it('refuses a storage collision with different content even when file sizes match', async () => {
    api.storage.upload.mockResolvedValue({ error: duplicate });
    api.storage.download.mockResolvedValue({ data: new NodeBlob(['brown']) });
    await expect(savePhotoUpload(prepare(), details)).rejects.toThrow('En annan bild');
    expect(api.insert).not.toHaveBeenCalled();
    expect(api.storage.remove).not.toHaveBeenCalled();
  });

  it('keeps the object if both the insert response and confirmation are lost and reconciles the edited retry', async () => {
    const attempt = prepare();
    const corrected = { ...details, caption: 'Nya blad' };
    api.single.mockResolvedValueOnce({ error: offline }).mockResolvedValueOnce({ error: duplicate }).mockResolvedValueOnce({ data: { id: attempt.id } });
    api.maybeSingle.mockResolvedValueOnce({ error: offline }).mockResolvedValueOnce({ data: { ...details, photo_url: attempt.path } });
    await expect(savePhotoUpload(attempt, details)).rejects.toEqual(offline);
    await expect(savePhotoUpload(attempt, corrected)).resolves.toEqual({ id: attempt.id });
    expect(api.insert.mock.calls.map(([row]) => row.id)).toEqual([attempt.id, attempt.id]);
    expect(api.storage.upload).toHaveBeenCalledTimes(1);
    expect(api.storage.remove).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenCalledExactlyOnceWith(corrected);
    expect(api.eq).toHaveBeenCalledWith('user_id', account);
    expect(api.eq).toHaveBeenCalledWith('photo_url', attempt.path);
  });

  it('recognizes the saved row after a lost response and protects an unrelated colliding row', async () => {
    const attempt = prepare();
    api.single.mockResolvedValue({ error: duplicate });
    api.maybeSingle.mockResolvedValueOnce({ data: { ...details, photo_url: attempt.path } }).mockResolvedValueOnce({ data: { ...details, photo_url: 'anna/other.jpg' } });
    await expect(savePhotoUpload(attempt, details)).resolves.toEqual({ id: attempt.id });
    await expect(savePhotoUpload(attempt, details)).rejects.toThrow('Välj din bild igen');
    expect(api.update).not.toHaveBeenCalled();
    expect(api.storage.remove).not.toHaveBeenCalled();
  });

  it('can reupload after a definite bad reference but protects a still-unconfirmed previous insert', async () => {
    const attempt = prepare();
    api.maybeSingle.mockResolvedValue({ data: null, error: null });
    api.single.mockResolvedValueOnce({ error: rejected }).mockResolvedValueOnce({ error: offline }).mockResolvedValueOnce({ error: rejected });
    await expect(savePhotoUpload(attempt, details)).rejects.toEqual(rejected);
    await expect(savePhotoUpload(attempt, details)).rejects.toEqual(offline);
    await expect(savePhotoUpload(attempt, details)).rejects.toEqual(rejected);
    expect(api.storage.upload).toHaveBeenCalledTimes(2);
    expect(api.storage.remove).toHaveBeenCalledExactlyOnceWith([attempt.path]);
  });

  it('refuses a draft belonging to an earlier account', async () => {
    api.auth.getUser.mockResolvedValue({ data: { user: { id: 'another' } } });
    await expect(savePhotoUpload(prepare(), details)).rejects.toThrow('Logga in igen');
    expect(api.storage.from).not.toHaveBeenCalled();
  });

  it('keeps an unconfirmed file and retries the same bytes and record after an empty response', async () => {
    const attempt = prepare();
    api.single.mockResolvedValueOnce({ data: null, error: null }).mockResolvedValueOnce({ error: duplicate });
    api.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: { ...details, photo_url: attempt.path }, error: null });
    await expect(savePhotoUpload(attempt, details)).rejects.toThrow('kunde inte bekräftas');
    await expect(savePhotoUpload(attempt, details)).resolves.toEqual({ id: attempt.id });
    expect(api.storage.upload).toHaveBeenCalledExactlyOnceWith(attempt.path, attempt.file, { contentType: attempt.file.type, upsert: false });
    expect(api.insert.mock.calls.map(([row]) => row.id)).toEqual([attempt.id, attempt.id]);
    expect(api.storage.remove).not.toHaveBeenCalled();
  });

  it('can confirm an empty insert response by reading the same saved photo', async () => {
    const attempt = prepare();
    api.single.mockResolvedValueOnce({ data: null, error: null });
    api.maybeSingle.mockResolvedValueOnce({ data: { ...details, photo_url: attempt.path }, error: null });
    await expect(savePhotoUpload(attempt, details)).resolves.toEqual({ id: attempt.id });
    expect(api.storage.remove).not.toHaveBeenCalled();
  });

  it('does not report success for an unconfirmed caption correction', async () => {
    const attempt = prepare();
    const corrected = { ...details, caption: 'Nya blad' };
    api.single.mockResolvedValueOnce({ error: duplicate }).mockResolvedValueOnce({ data: null, error: null });
    api.maybeSingle.mockResolvedValueOnce({ data: { ...details, photo_url: attempt.path } });
    await expect(savePhotoUpload(attempt, corrected)).rejects.toThrow('ändringar kunde inte bekräftas');
    expect(api.storage.remove).not.toHaveBeenCalled();
    api.single.mockResolvedValueOnce({ error: duplicate });
    api.maybeSingle.mockResolvedValueOnce({ data: { ...corrected, photo_url: attempt.path } });
    await expect(savePhotoUpload(attempt, corrected)).resolves.toEqual({ id: attempt.id });
    expect(api.update).toHaveBeenCalledTimes(1);
  });
});
