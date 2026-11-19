import { describe, expect, it } from 'vitest';
import { UPLOAD_LIMITS } from '@gradewise/shared';
import { addFiles, checkFile } from './uploads';

const file = (name: string, size = 1000, type = 'application/pdf'): File => new File([new Uint8Array(size)], name, { type, lastModified: 1 });

describe('client upload checks', () => {
  it('accepts supported types', () => {
    expect(checkFile(file('a.pdf'))).toBeNull();
    expect(checkFile(file('b.JPG', 10, 'image/jpeg'))).toBeNull();
    expect(checkFile(file('c.webp', 10, 'image/webp'))).toBeNull();
  });

  it('rejects unsupported, empty and oversized files with a reason', () => {
    expect(checkFile(file('notes.docx', 10, 'application/msword'))).toMatch(/Unsupported/);
    expect(checkFile({ name: 'x.pdf', size: 0, type: 'application/pdf' })).toMatch(/empty/);
    expect(checkFile({ name: 'x.pdf', size: UPLOAD_LIMITS.maxFileBytes + 1, type: 'application/pdf' })).toMatch(/Larger than/);
  });

  it('keeps good files, reports bad ones and skips duplicates', () => {
    const first = addFiles([], [file('a.pdf'), file('bad.exe', 5, 'application/octet-stream')]);
    expect(first.files.map((f) => f.name)).toEqual(['a.pdf']);
    expect(first.rejected).toHaveLength(1);
    const again = addFiles(first.files, [file('a.pdf')]);
    expect(again.files).toHaveLength(1);
    expect(again.rejected[0]?.reason).toMatch(/Already/);
  });

  it('enforces the per-upload file limit', () => {
    const many = Array.from({ length: UPLOAD_LIMITS.maxFilesPerRequest + 2 }, (_, i) => file(`p${i}.pdf`));
    const res = addFiles([], many);
    expect(res.files).toHaveLength(UPLOAD_LIMITS.maxFilesPerRequest);
    expect(res.rejected).toHaveLength(2);
  });
});
