import { beforeEach, describe, expect, it, vi } from 'vitest';
import { shareNativeFile } from './nativeExport';

const mocks = vi.hoisted(() => ({ readdir: vi.fn(), deleteFile: vi.fn(), writeFile: vi.fn(), share: vi.fn() }));
vi.mock('@capacitor/filesystem', () => ({ Directory: { Cache: 'CACHE' }, Filesystem: mocks }));
vi.mock('@capacitor/share', () => ({ Share: { share: mocks.share } }));
beforeEach(() => { vi.clearAllMocks(); mocks.readdir.mockResolvedValue({ files: [] }); mocks.deleteFile.mockResolvedValue({}); mocks.share.mockResolvedValue({}); });

describe('native photo export after account changes', () => {
  it('removes just the newly written export if logout completes during the write', async () => {
    let active = true;
    mocks.writeFile.mockImplementation(async () => { active = false; return { uri: 'cache://photo.png' }; });
    await expect(shareNativeFile(new Blob(['png']), 'photo.png', { canContinue: () => active })).rejects.toMatchObject({ name: 'AbortError' });
    expect(mocks.deleteFile).toHaveBeenCalledExactlyOnceWith({ path: expect.stringMatching(/^od-account-export-[a-f0-9-]+-photo\.png$/), directory: 'CACHE' });
    expect(mocks.deleteFile.mock.calls[0][0].path).toBe(mocks.writeFile.mock.calls[0][0].path);
    expect(mocks.share).not.toHaveBeenCalled();
  });
});
