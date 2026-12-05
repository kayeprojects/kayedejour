import { describe, it, expect, vi, beforeEach } from 'vitest';

const upload = vi.fn();
const getPublicUrl = vi.fn((path: string) => ({ data: { publicUrl: `https://cdn.test/${path}` } }));

vi.mock('../supabase', () => ({
  supabase: {
    storage: {
      from: vi.fn(() => ({ upload, getPublicUrl })),
    },
  },
}));

import { validateImageFile, describeUploadError, uploadJournalImage, MAX_IMAGE_BYTES } from '../imageUpload';

beforeEach(() => {
  upload.mockReset();
  getPublicUrl.mockClear();
});

function fakeFile(name: string, type: string, size = 10): File {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('validateImageFile', () => {
  it('accepts a normal image', () => {
    expect(validateImageFile(fakeFile('a.png', 'image/png'))).toBeNull();
  });

  it('rejects non-images', () => {
    expect(validateImageFile(fakeFile('a.pdf', 'application/pdf'))).toMatch(/not an image/i);
  });

  it('rejects files over 10 MB', () => {
    expect(validateImageFile(fakeFile('a.png', 'image/png', MAX_IMAGE_BYTES + 1))).toMatch(/10 MB/);
  });
});

describe('uploadJournalImage', () => {
  it('uploads inside the signed-in user folder, the only path the RLS policy allows', async () => {
    upload.mockResolvedValue({ error: null });
    const url = await uploadJournalImage(fakeFile('pic.jpg', 'image/jpeg'), 'user-123', 'medium');

    const [path, , options] = upload.mock.calls[0];
    expect(path).toMatch(/^user-123\/.+_medium\.jpg$/);
    expect(options).toMatchObject({ contentType: 'image/jpeg', upsert: false });
    expect(url).toBe(`https://cdn.test/${path}`);
  });

  it('throws the storage error so the caller can explain it', async () => {
    const err = new Error('new row violates row-level security policy');
    upload.mockResolvedValue({ error: err });
    await expect(uploadJournalImage(fakeFile('pic.jpg', 'image/jpeg'), 'u', 'thumb')).rejects.toBe(err);
  });
});

describe('describeUploadError', () => {
  it('turns the RLS error into an actionable message', () => {
    expect(describeUploadError(new Error('new row violates row-level security policy'))).toMatch(/migration/i);
  });

  it('explains a missing bucket', () => {
    expect(describeUploadError(new Error('Bucket not found'))).toMatch(/bucket/i);
  });

  it('explains network failures', () => {
    expect(describeUploadError(new Error('Failed to fetch'))).toMatch(/connection/i);
  });
});
