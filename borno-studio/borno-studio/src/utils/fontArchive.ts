import JSZip from 'jszip';
import { readBlobAsArrayBuffer } from '@/utils/blob';
import { ALLOWED_FONT_EXTENSIONS, getFileExtension } from '@/utils/validation';

/**
 * Broad accept string that works reliably on Desktop browsers and Android file pickers
 * (Android DocumentsUI can grey out .ttf/.otf files if only strict font/* MIMEs are listed).
 */
export const FONT_FILE_ACCEPT = [
  '.ttf',
  '.otf',
  '.woff',
  '.woff2',
  '.zip',
  'font/ttf',
  'font/otf',
  'font/woff',
  'font/woff2',
  'application/x-font-ttf',
  'application/x-font-opentype',
  'application/font-woff',
  'application/font-woff2',
  'application/zip',
  'application/x-zip-compressed',
  'application/octet-stream',
].join(',');

const MIME_BY_EXT: Record<string, string> = {
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
};

function getBaseFileName(path: string): string {
  const normalized = path.replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/');
  return idx === -1 ? normalized : normalized.slice(idx + 1);
}

/**
 * Expands any uploaded .zip font bundles (common on Bangla & Google font sites) into
 * individual font File objects while passing regular font files straight through.
 * Automatically ignores macOS __MACOSX metadata and hidden dot-files.
 */
export async function extractFontFilesFromUploads(
  files: File[]
): Promise<{ fontFiles: File[]; errors: string[] }> {
  const fontFiles: File[] = [];
  const errors: string[] = [];

  for (const file of files) {
    const ext = getFileExtension(file.name);
    if (ext !== 'zip') {
      fontFiles.push(file);
      continue;
    }

    try {
      const buffer = await readBlobAsArrayBuffer(file);
      const zip = await JSZip.loadAsync(buffer);
      let extractedCount = 0;

      for (const [entryPath, entry] of Object.entries(zip.files)) {
        if (entry.dir) continue;
        if (entryPath.includes('__MACOSX/')) continue;

        const baseName = getBaseFileName(entryPath);
        if (!baseName || baseName.startsWith('.')) continue;

        const entryExt = getFileExtension(baseName);
        if (!(ALLOWED_FONT_EXTENSIONS as readonly string[]).includes(entryExt)) {
          continue;
        }

        const bytes = await entry.async('uint8array');
        const mime = MIME_BY_EXT[entryExt] || 'application/octet-stream';
        fontFiles.push(new File([bytes], baseName, { type: mime }));
        extractedCount += 1;
      }

      if (extractedCount === 0) {
        errors.push(
          `${file.name}: No supported font files (.ttf, .otf, .woff, .woff2) were found inside this ZIP archive.`
        );
      }
    } catch {
      errors.push(`${file.name}: Could not open ZIP archive. Please verify the file is a valid ZIP.`);
    }
  }

  return { fontFiles, errors };
}
