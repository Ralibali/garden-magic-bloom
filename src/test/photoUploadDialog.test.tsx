import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PhotoUploadDialog } from '@/components/photos/PhotoUploadDialog';

const mocks = vi.hoisted(() => ({ prepare: vi.fn(), save: vi.fn(), activity: vi.fn(), toast: vi.fn(), invalidate: vi.fn() }));
vi.mock('@/lib/prepareGardenPhoto', () => ({ prepareGardenPhoto: mocks.prepare }));
vi.mock('@/lib/photoUpload', () => ({
  preparePhotoUpload: (accountId: string, file: File) => ({ id: 'attempt', path: `${accountId}/attempt.${file.type.split('/')[1]}`, accountId, file }),
  savePhotoUpload: mocks.save,
}));
vi.mock('@/lib/analytics', () => ({ recordProductActivity: mocks.activity }));
vi.mock('@/hooks/use-toast', () => ({ toast: mocks.toast }));
vi.mock('@/lib/photoAlbum', () => ({ invalidatePhotoAlbum: mocks.invalidate }));

const initial = { sowing_id: 'sowing-a', bed_id: 'bed-a' };
const sowings = [{ id: 'sowing-a', variety: 'Sungold', sow_date: '2026-03-20', status: 'sown', plant_kind: 'edible', bed_id: 'bed-a' }];
const beds = [{ id: 'bed-a', name: 'Växthuset' }];
const source = () => new File(['original'], 'camera.jpg', { type: 'image/jpeg' });
const compressed = () => new File(['smaller'], 'camera.webp', { type: 'image/webp' });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
function mount() {
  const onClose = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = (accountId = 'account-a') => <QueryClientProvider client={client}><PhotoUploadDialog accountId={accountId} initial={accountId === 'account-a' ? initial : {}} beds={accountId === 'account-a' ? beds : []} sowings={accountId === 'account-a' ? sowings : []} plants={[]} onClose={onClose} /></QueryClientProvider>;
  const rendered = render(view());
  return { ...rendered, onClose, switchAccount: () => rendered.rerender(view('account-b')) };
}
function choose(file: File) { fireEvent.change(screen.getByLabelText('Välj bildfil'), { target: { files: [file] } }); }
const save = () => screen.getByRole('button', { name: 'Spara foto' });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.prepare.mockImplementation(async file => file);
  mocks.save.mockResolvedValue({ id: 'photo-a' });
  mocks.invalidate.mockResolvedValue(undefined);
  mocks.activity.mockResolvedValue(undefined);
  URL.createObjectURL = vi.fn(file => `blob:${(file as File).name}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

describe('mobile photo saving', () => {
  it('keeps the selected cultivation visible and saves its prepared file once despite two submits', async () => {
    const pending = deferred<{ id: string }>();
    const prepared = compressed();
    mocks.prepare.mockResolvedValue(prepared);
    mocks.save.mockReturnValue(pending.promise);
    const view = mount();
    expect(screen.getByText('Sungold · Växthuset')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ändra datum eller odling' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    choose(source());
    await waitFor(() => expect(save()).toBeEnabled());
    fireEvent.change(screen.getByLabelText('Bildtext (valfritt)'), { target: { value: 'Första bladen' } });
    const form = save().closest('form')!;
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
    expect(mocks.save.mock.calls[0][0]).toMatchObject({ accountId: 'account-a', file: prepared });
    expect(mocks.save.mock.calls[0][1]).toMatchObject({ caption: 'Första bladen', sowing_id: 'sowing-a', bed_id: 'bed-a', my_plant_id: null });
    expect(view.onClose).not.toHaveBeenCalled();
    await act(async () => pending.resolve({ id: 'photo-a' }));
    await waitFor(() => expect(view.onClose).toHaveBeenCalledOnce());
  });

  it('processes choices in order but never lets an old result replace the latest photo', async () => {
    const first = deferred<File>();
    const second = deferred<File>();
    mocks.prepare.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    mount();
    choose(new File(['a'], 'first.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalledOnce());
    choose(new File(['b'], 'second.jpg', { type: 'image/jpeg' }));
    expect(screen.getByRole('button', { name: 'Förbereder bilden…' })).toBeDisabled();
    await act(async () => first.resolve(new File(['old'], 'old.jpg', { type: 'image/jpeg' })));
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalledTimes(2));
    expect(screen.queryByAltText('Förhandsvisning av ditt foto')).not.toBeInTheDocument();
    const latest = new File(['new'], 'latest.jpg', { type: 'image/jpeg' });
    await act(async () => second.resolve(latest));
    await waitFor(() => expect(save()).toBeEnabled());
    fireEvent.click(save());
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
    expect(mocks.save.mock.calls[0][0].file).toBe(latest);
  });

  it('reuses the same prepared file and attempt when retrying after an upload error', async () => {
    const prepared = compressed();
    mocks.prepare.mockResolvedValue(prepared);
    mocks.save.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ id: 'photo-a' });
    const view = mount();
    choose(source());
    await waitFor(() => expect(save()).toBeEnabled());
    fireEvent.click(save());
    await screen.findByText(/Uppladdningen misslyckades/);
    expect(view.onClose).not.toHaveBeenCalled();
    expect(mocks.activity).not.toHaveBeenCalled();
    fireEvent.click(save());
    await waitFor(() => expect(view.onClose).toHaveBeenCalledOnce());
    expect(mocks.prepare).toHaveBeenCalledOnce();
    expect(mocks.save.mock.calls[1][0]).toBe(mocks.save.mock.calls[0][0]);
    expect(mocks.save.mock.calls[1][0].file).toBe(prepared);
  });

  it('clears an older valid choice when a newly selected file is invalid', async () => {
    mount();
    choose(source());
    await waitFor(() => expect(save()).toBeEnabled());
    choose(new File(['text'], 'wrong.txt', { type: 'text/plain' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Välj en bildfil.');
    expect(save()).toBeDisabled();
    expect(screen.queryByAltText('Förhandsvisning av ditt foto')).not.toBeInTheDocument();
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('discards pending preparation when the account changes', async () => {
    const pending = deferred<File>();
    mocks.prepare.mockReturnValueOnce(pending.promise).mockImplementation(async file => file);
    const view = mount();
    choose(source());
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalledOnce());
    view.switchAccount();
    await act(async () => pending.resolve(compressed()));
    expect(save()).toBeDisabled();
    expect(screen.queryByText('Sungold · Växthuset')).not.toBeInTheDocument();
    choose(source());
    await waitFor(() => expect(save()).toBeEnabled());
    fireEvent.click(save());
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
    expect(mocks.save.mock.calls[0][0].accountId).toBe('account-b');
  });

  it('does not close the next account dialog or record its predecessor’s pending save there', async () => {
    const pending = deferred<{ id: string }>();
    mocks.save.mockReturnValue(pending.promise);
    const view = mount();
    choose(source());
    await waitFor(() => expect(save()).toBeEnabled());
    fireEvent.click(save());
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
    view.switchAccount();
    await act(async () => pending.resolve({ id: 'photo-a' }));
    expect(view.onClose).not.toHaveBeenCalled();
    expect(mocks.activity).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });

  it('lets the gardener edit context and prevents a future date from being saved', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Ändra datum eller odling' }));
    expect(screen.getByLabelText('Koppla foto till sådd')).toHaveValue('sowing-a');
    choose(source());
    await waitFor(() => expect(save()).toBeEnabled());
    fireEvent.change(screen.getByLabelText('När togs bilden?'), { target: { value: '2999-01-01' } });
    expect(save()).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Välj idag eller ett tidigare datum');
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
