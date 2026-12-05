import { describe, expect, it } from 'vitest';
import { ownedPhotoPath } from '../../supabase/functions/_shared/ownedPhotoPath';
const backend = 'https://example.test';
describe('private photo references', () => {
  it('accepts owned current and older references', () => {
    expect(ownedPhotoPath('alex/plants/picture.jpg','alex',backend)).toBe('alex/plants/picture.jpg');
    expect(ownedPhotoPath(backend+'/storage/v1/object/public/plant-photos/alex/picture.jpg','alex',backend)).toBe('alex/picture.jpg');
  });
  it('rejects another owner and noncanonical references', () => {
    for (const path of ['sam/image.jpg', 'alex/../sam/image.jpg', 'alex/%2Fimage.jpg', 'https://elsewhere.test/image.jpg']) {
      expect(ownedPhotoPath(path,'alex',backend)).toBeNull();
    }
  });
});
