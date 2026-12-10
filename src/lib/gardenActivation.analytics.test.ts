import { File as NodeFile } from 'node:buffer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(), from: vi.fn(), insert: vi.fn(), update: vi.fn(), select: vi.fn(),
  eq: vi.fn(), is: vi.fn(), single: vi.fn(), maybeSingle: vi.fn(),
  upload: vi.fn(), download: vi.fn(), remove: vi.fn(), isNativeApp: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  auth: { getUser: mocks.getUser },
  from: mocks.from,
  storage: { from: () => ({ upload: mocks.upload, download: mocks.download, remove: mocks.remove }) },
} }));
vi.mock('@/lib/native', () => ({ isNativeApp: mocks.isNativeApp }));

let runtime: typeof import('./ga4Runtime');
let diary: typeof import('./diaryApi');
let photos: typeof import('./photoUpload');
const originalPush = history.pushState;
const originalReplace = history.replaceState;
const events = () => (window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer
  .map(row => Array.from(row)).filter(row => row[0] === 'event' && row[1] !== 'page_view');
const draft = { accountId: 'PRIVATE_ACCOUNT', clientId: 'PRIVATE_NOTE_ID', note: 'PRIVATE_NOTE', date: '2024-04-19' };
const details = { caption: 'PRIVATE_CAPTION', taken_at: '2024-04-19', my_plant_id: null, sowing_id: 'PRIVATE_SOWING', bed_id: 'PRIVATE_BED' };

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.isNativeApp.mockReturnValue(false);
  mocks.getUser.mockResolvedValue({ data: { user: { id: draft.accountId } }, error: null });
  for (const mock of [mocks.from, mocks.insert, mocks.update, mocks.select, mocks.eq, mocks.is]) mock.mockReturnValue(mocks);
  mocks.single.mockResolvedValue({ data: { id: 'PRIVATE_RECORD' }, error: null });
  mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
  mocks.upload.mockResolvedValue({ error: null });
  history.pushState = originalPush;
  history.replaceState = originalReplace;
  history.replaceState({}, '', '/app/timeline?private=value#private-fragment');
  document.head.querySelectorAll('script').forEach(el => el.remove());
  localStorage.clear();
  delete (window as unknown as { gtag?: unknown }).gtag;
  (window as unknown as { dataLayer: unknown[] }).dataLayer = [];
  runtime = await import('./ga4Runtime');
  runtime.initGa4({ measurementId: 'G-TEST123456', hosts: [location.hostname], excluded: ['/app/admin', '/admin'], consentKey: 'activation-test' });
  diary = await import('./diaryApi');
  photos = await import('./photoUpload');
});
afterEach(() => { history.pushState = originalPush; history.replaceState = originalReplace; });

const cases = [
  { event: 'diary_note_created', prepare: () => () => diary.saveDiaryNote(draft) },
  { event: 'garden_photo_uploaded', prepare: () => {
    const attempt = photos.preparePhotoUpload(draft.accountId, new NodeFile(['green'], 'PRIVATE_FILE.jpg', { type: 'image/jpeg' }) as unknown as File);
    return () => photos.savePhotoUpload(attempt, details);
  } },
];

describe.each(cases)('$event records persisted value', ({ event, prepare }) => {
  it('records only after confirmation and sends no personal or record data', async () => {
    runtime.setAnalyticsConsent(true);
    let confirm: (value: unknown) => void;
    mocks.single.mockImplementationOnce(() => new Promise(resolve => { confirm = resolve; }));
    const saving = prepare()();
    await vi.waitFor(() => expect(mocks.single).toHaveBeenCalledOnce());
    expect(events()).toEqual([]);
    confirm!({ data: { id: 'PRIVATE_RECORD' }, error: null });
    await expect(saving).resolves.toEqual({ id: 'PRIVATE_RECORD' });
    expect(events().map(row => row[1])).toEqual([event]);
    expect(events()[0][2]).toMatchObject({ page_location: `${location.origin}/app/timeline`, page_title: '/app/timeline' });
    expect(JSON.stringify(events()[0][2])).not.toMatch(/PRIVATE_|private=value|private-fragment|caption|note|account_id|sowing_id|bed_id|photo_url/);
  });

  it('does not count a rejected save or missing returned row', async () => {
    runtime.setAnalyticsConsent(true);
    mocks.single.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'Save rejected' } });
    mocks.remove.mockResolvedValue({ error: null });
    await expect(prepare()()).rejects.toMatchObject({ message: 'Save rejected' });
    mocks.single.mockResolvedValueOnce({ data: null, error: null });
    if (event === 'garden_photo_uploaded') await expect(prepare()()).rejects.toThrow('kunde inte bekräftas');
    else await expect(prepare()()).resolves.toBeNull();
    expect(events()).toEqual([]);
  });

  it('keeps saving available without consent and does not replay the save on consent', async () => {
    await expect(prepare()()).resolves.toEqual({ id: 'PRIVATE_RECORD' });
    expect(events()).toEqual([]);
    expect(document.querySelector('script[src*="googletagmanager"]')).toBeNull();
    runtime.setAnalyticsConsent(true);
    expect(events()).toEqual([]);
  });

  it('honors withdrawal while the save is pending', async () => {
    runtime.setAnalyticsConsent(true);
    let confirm: (value: unknown) => void;
    mocks.single.mockImplementationOnce(() => new Promise(resolve => { confirm = resolve; }));
    const saving = prepare()();
    await vi.waitFor(() => expect(mocks.single).toHaveBeenCalledOnce());
    runtime.setAnalyticsConsent(false);
    confirm!({ data: { id: 'PRIVATE_RECORD' }, error: null });
    await saving;
    expect(events()).toEqual([]);
  });

  it('does not record native-app saves or saves from a different account', async () => {
    runtime.setAnalyticsConsent(true);
    mocks.isNativeApp.mockReturnValue(true);
    await prepare()();
    expect(events()).toEqual([]);
    mocks.isNativeApp.mockReturnValue(false);
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'ANOTHER_PRIVATE_ACCOUNT' } }, error: null });
    await expect(prepare()()).rejects.toThrow('Logga in igen');
    expect(events()).toEqual([]);
  });
});

describe('activation does not count existing data as a new save', () => {
  it('does not count a diary edit or a duplicate recovered on retry', async () => {
    runtime.setAnalyticsConsent(true);
    await diary.saveDiaryNote({ ...draft, id: draft.clientId });
    mocks.single.mockResolvedValueOnce({ data: null, error: { code: '23505', message: 'duplicate' } });
    mocks.maybeSingle.mockResolvedValue({ data: { id: draft.clientId, note: draft.note, created_at: '2024-04-19T12:00:00Z' }, error: null });
    await diary.saveDiaryNote(draft);
    expect(events()).toEqual([]);
  });

  it('does not count a recovered photo insert or its corrected caption twice', async () => {
    runtime.setAnalyticsConsent(true);
    const attempt = photos.preparePhotoUpload(draft.accountId, new NodeFile(['green'], 'PRIVATE_FILE.jpg', { type: 'image/jpeg' }) as unknown as File);
    await photos.savePhotoUpload(attempt, details);
    mocks.single.mockResolvedValueOnce({ data: null, error: { code: '23505', message: 'duplicate' } });
    mocks.maybeSingle.mockResolvedValue({ data: { ...details, photo_url: attempt.path }, error: null });
    await photos.savePhotoUpload(attempt, { ...details, caption: 'PRIVATE_EDIT' });
    expect(events().map(row => row[1])).toEqual(['garden_photo_uploaded']);
  });
});
