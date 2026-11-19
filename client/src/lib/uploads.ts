import { UPLOAD_LIMITS } from '@gradewise/shared';
import { formatBytes } from './format';

export interface ClientRejection {
  name: string;
  reason: string;
}

const fileKey = (f: File): string => `${f.name}:${f.size}:${f.lastModified}`;

/** Why a file cannot be uploaded, or null if it is acceptable. Mirrors the server's limits. */
export function checkFile(file: Pick<File, 'name' | 'size' | 'type'>): string | null {
  const dot = file.name.lastIndexOf('.');
  const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
  const extOk = (UPLOAD_LIMITS.acceptedExtensions as readonly string[]).includes(ext);
  const mimeOk = file.type === '' || (UPLOAD_LIMITS.acceptedMimeTypes as readonly string[]).includes(file.type);
  if (!extOk || !mimeOk) return 'Unsupported file type. Use PDF, JPG, PNG or WebP.';
  if (file.size === 0) return 'The file is empty.';
  if (file.size > UPLOAD_LIMITS.maxFileBytes) {
    return `Larger than ${formatBytes(UPLOAD_LIMITS.maxFileBytes)} (this one is ${formatBytes(file.size)}).`;
  }
  return null;
}

/** Add newly chosen files to the current selection, collecting the ones that are refused. */
export function addFiles(current: File[], incoming: File[]): { files: File[]; rejected: ClientRejection[] } {
  const files = [...current];
  const rejected: ClientRejection[] = [];
  const seen = new Set(current.map(fileKey));
  for (const f of incoming) {
    const problem = checkFile(f);
    if (problem) rejected.push({ name: f.name, reason: problem });
    else if (seen.has(fileKey(f))) rejected.push({ name: f.name, reason: 'Already added.' });
    else if (files.length >= UPLOAD_LIMITS.maxFilesPerRequest) {
      rejected.push({ name: f.name, reason: `Only ${UPLOAD_LIMITS.maxFilesPerRequest} files can be uploaded at once. Upload the rest in another batch.` });
    } else {
      files.push(f);
      seen.add(fileKey(f));
    }
  }
  return { files, rejected };
}
