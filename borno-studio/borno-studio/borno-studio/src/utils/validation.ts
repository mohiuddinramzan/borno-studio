import type { FontFormat, ProjectExportJSON } from '@/types';
import { readBlobHeader } from '@/utils/blob';

export const ALLOWED_VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov'] as const;
export const ALLOWED_VIDEO_MIMES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
];

export const ALLOWED_FONT_EXTENSIONS: FontFormat[] = ['ttf', 'otf', 'woff', 'woff2'];

export interface ValidationResult {
  valid: boolean;
  error?: string;
  warning?: string;
}

export function getFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1) return '';
  return fileName.slice(idx + 1).toLowerCase();
}

export function containsBengaliScript(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

/**
 * Estimates peak RAM footprint (MB) for browser-based Canvas + MediaRecorder + FFmpeg.wasm export.
 * Used to warn Android / low-RAM mobile browsers before starting 1080p or long exports.
 */
export function estimateExportMemoryMB(
  width: number,
  height: number,
  durationSeconds: number,
  quality: 'high' | 'medium' | 'fast'
): number {
  const bitrateMbps = quality === 'high' ? 8 : quality === 'medium' ? 4.5 : 2.2;
  const recordedSizeMB = (bitrateMbps * Math.max(1, durationSeconds)) / 8;
  const canvasFrameMB = (width * height * 4) / (1024 * 1024);
  // WASM linear memory (~96MB baseline) + input/output buffers (~2.5x recorded size) + canvas surfaces
  return Math.round(96 + recordedSizeMB * 2.5 + canvasFrameMB * 4);
}

export function isLikelyMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export function validateVideoFile(file: File, maxSizeMB = 500): ValidationResult {
  const ext = getFileExtension(file.name);
  const extOk = (ALLOWED_VIDEO_EXTENSIONS as readonly string[]).includes(ext);
  const mimeOk = !file.type || ALLOWED_VIDEO_MIMES.includes(file.type.toLowerCase());

  if (!extOk && !mimeOk) {
    return {
      valid: false,
      error: `Unsupported video format (.${ext || 'unknown'}). Please import MP4, WebM, or MOV.`,
    };
  }

  const sizeMB = file.size / (1024 * 1024);
  if (sizeMB > maxSizeMB) {
    return {
      valid: false,
      error: `Video file (${sizeMB.toFixed(1)} MB) exceeds the configured limit of ${maxSizeMB} MB. You can adjust this limit in Settings.`,
    };
  }

  let warning: string | undefined;
  if (sizeMB > 150) {
    warning = `Large video file (${sizeMB.toFixed(1)} MB). Mobile browsers may experience slower export performance.`;
  }

  return { valid: true, warning };
}

export type FontContainerKind = 'sfnt' | 'woff' | 'woff2' | 'ttc';

/**
 * Identifies a font container from its first four bytes.
 * - sfnt: TrueType (0x00010000 or "true") and OpenType/CFF ("OTTO")
 * - woff / woff2: web font containers
 * - ttc: TrueType Collection ("ttcf") — recognised only so it can be rejected with a clear message
 */
export function detectFontContainer(header: Uint8Array): FontContainerKind | null {
  if (header.length < 4) return null;
  const sig = String.fromCharCode(header[0], header[1], header[2], header[3]);
  if (header[0] === 0x00 && header[1] === 0x01 && header[2] === 0x00 && header[3] === 0x00) {
    return 'sfnt';
  }
  switch (sig) {
    case 'true':
    case 'OTTO':
      return 'sfnt';
    case 'wOFF':
      return 'woff';
    case 'wOF2':
      return 'woff2';
    case 'ttcf':
      return 'ttc';
    default:
      return null;
  }
}

const EXPECTED_CONTAINER_BY_EXTENSION: Record<FontFormat, FontContainerKind> = {
  ttf: 'sfnt',
  otf: 'sfnt',
  woff: 'woff',
  woff2: 'woff2',
};

export async function validateFontFile(
  file: File,
  maxSizeMB = 25
): Promise<ValidationResult & { format?: FontFormat }> {
  const ext = getFileExtension(file.name) as FontFormat;
  if (!ALLOWED_FONT_EXTENSIONS.includes(ext)) {
    return {
      valid: false,
      error: `Unsupported font format (.${ext || 'unknown'}). Supported formats: TTF, OTF, WOFF, WOFF2.`,
    };
  }

  const sizeMB = file.size / (1024 * 1024);
  if (sizeMB > maxSizeMB) {
    return {
      valid: false,
      error: `Font file (${sizeMB.toFixed(1)} MB) exceeds the limit of ${maxSizeMB} MB.`,
    };
  }

  if (file.size < 12) {
    return {
      valid: false,
      error: 'Font file appears to be empty or corrupted.',
    };
  }

  // The binary signature MUST be verified. If it cannot be read, the font is rejected.
  let container: FontContainerKind | null;
  try {
    const header = await readBlobHeader(file, 4);
    container = detectFontContainer(header);
  } catch {
    return {
      valid: false,
      error: 'Could not read the font file to verify its format. Please try selecting it again.',
    };
  }

  if (container === 'ttc') {
    return {
      valid: false,
      error:
        'TrueType Collection (.ttc) files are not supported. Please extract a single TTF or OTF font from the collection.',
    };
  }

  if (!container) {
    return {
      valid: false,
      error:
        'Invalid font binary signature. The file does not appear to be a valid TTF, OTF, WOFF, or WOFF2 font.',
    };
  }

  if (container !== EXPECTED_CONTAINER_BY_EXTENSION[ext]) {
    return {
      valid: false,
      error: `The file extension (.${ext}) does not match the font data (${container.toUpperCase()}). Please rename or re-export the font.`,
    };
  }

  return { valid: true, format: ext };
}

export function sanitizeFontFamilyName(rawName: string): string {
  const base = rawName.replace(/\.[^/.]+$/, '').trim();
  const cleaned = base
    .replace(/[^a-zA-Z0-9\u0980-\u09FF _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || `BornoFont_${Date.now().toString(36)}`;
}

/**
 * Splits text into Unicode extended grapheme clusters so Bengali যুক্তাক্ষর, কার, ফলা, রেফ
 * are NEVER split mid-cluster during letter-by-letter or typewriter animations.
 */
export function splitBengaliGraphemes(text: string): string[] {
  if (!text) return [];
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter('bn', { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text), (s) => s.segment);
  }
  const chars = Array.from(text);
  const clusters: string[] = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const code = ch.charCodeAt(0);
    const isCombining =
      (code >= 0x0981 && code <= 0x0983) ||
      code === 0x09bc ||
      (code >= 0x09be && code <= 0x09cd) ||
      code === 0x09d7 ||
      code === 0x200c ||
      code === 0x200d;

    if (clusters.length > 0) {
      const prev = clusters[clusters.length - 1];
      const prevEndsWithVirama = prev.endsWith('\u09cd') || prev.endsWith('\u200d');
      if (isCombining || prevEndsWithVirama) {
        clusters[clusters.length - 1] += ch;
        continue;
      }
    }
    clusters.push(ch);
  }
  return clusters;
}

export function splitWords(text: string): string[] {
  if (!text.trim()) return [];
  return text.trim().split(/\s+/);
}

export function validateProjectImportJSON(data: unknown): {
  valid: boolean;
  parsed?: ProjectExportJSON;
  error?: string;
} {
  if (!data || typeof data !== 'object') {
    return { valid: false, error: 'Invalid project file: expected JSON object.' };
  }
  const obj = data as Record<string, unknown>;
  if (typeof obj.schemaVersion !== 'number' || obj.schemaVersion < 1) {
    return { valid: false, error: 'Invalid or missing schemaVersion in project file.' };
  }
  if (!obj.project || typeof obj.project !== 'object') {
    return { valid: false, error: 'Invalid project file: missing project payload.' };
  }
  const proj = obj.project as Record<string, unknown>;
  if (typeof proj.name !== 'string' || !Array.isArray(proj.tracks) || !Array.isArray(proj.subtitles)) {
    return {
      valid: false,
      error: 'Corrupted project structure: name, tracks, and subtitles are required.',
    };
  }
  return { valid: true, parsed: data as ProjectExportJSON };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
