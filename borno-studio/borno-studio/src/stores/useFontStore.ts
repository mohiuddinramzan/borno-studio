import { create } from 'zustand';
import type { FontRecord } from '@/types';
import { db } from '@/services/database/db';
import { generateId } from '@/utils/id';
import { sanitizeFontFamilyName, validateFontFile } from '@/utils/validation';
import { readBlobAsArrayBuffer } from '@/utils/blob';
import { extractFontFilesFromUploads } from '@/utils/fontArchive';

export interface SystemFontOption {
  familyName: string;
  displayName: string;
  isSystem: true;
}

export const SYSTEM_BENGALI_FONTS: SystemFontOption[] = [
  { familyName: 'Noto Sans Bengali', displayName: 'Noto Sans Bengali (System)', isSystem: true },
  { familyName: 'Hind Siliguri', displayName: 'Hind Siliguri (System)', isSystem: true },
  { familyName: 'Kalpurush', displayName: 'Kalpurush (System)', isSystem: true },
  { familyName: 'SolaimanLipi', displayName: 'SolaimanLipi (System)', isSystem: true },
  { familyName: 'Tiro Bangla', displayName: 'Tiro Bangla (System)', isSystem: true },
  { familyName: 'sans-serif', displayName: 'Default Sans-Serif', isSystem: true },
];

const registeredFontFaces = new Map<string, FontFace[]>();

/**
 * Outcome of trying to register a font with the browser:
 * - 'registered':  a real FontFace was loaded and added to document.fonts.
 * - 'unavailable': this environment has no FontFace/document.fonts (non-browser or test runtime).
 *                  Nothing was registered; the font data can still be stored and exported.
 * - 'failed':      the environment supports FontFace but the font could not be read or decoded.
 */
export type FontRegistrationStatus = 'registered' | 'unavailable' | 'failed';

function isFontFaceApiAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof FontFace !== 'undefined' &&
    Boolean(document.fonts)
  );
}

/**
 * Registers an uploaded Bengali font (TTF/OTF/WOFF/WOFF2) via CSS FontFace API.
 * Registers both range and static fallback weights so bold subtitle presets (700/900)
 * always render with the user's custom Bengali font instead of falling back to system fonts.
 *
 * Never reports a real-browser failure as success. Environments without the FontFace API
 * return 'unavailable' so callers can distinguish "not registered" from "registered".
 */
export async function registerFontInBrowser(font: FontRecord): Promise<FontRegistrationStatus> {
  if (!isFontFaceApiAvailable()) {
    return 'unavailable';
  }

  try {
    const existing = registeredFontFaces.get(font.id);
    if (existing && existing.length > 0) {
      await Promise.all(existing.map((f) => f.loaded));
      return 'registered';
    }

    const buffer = await readBlobAsArrayBuffer(font.blob);
    const loadedFaces: FontFace[] = [];

    try {
      const rangeFace = new FontFace(font.familyName, buffer.slice(0), {
        style: 'normal',
        weight: '100 900',
        display: 'swap',
      });
      const loaded = await rangeFace.load();
      document.fonts.add(loaded);
      loadedFaces.push(loaded);
    } catch {
      // Fallback for browsers rejecting weight ranges on static TTF/OTF files
      for (const weight of ['400', '700', '900']) {
        const face = new FontFace(font.familyName, buffer.slice(0), {
          style: 'normal',
          weight,
          display: 'swap',
        });
        const loaded = await face.load();
        document.fonts.add(loaded);
        loadedFaces.push(loaded);
      }
    }

    registeredFontFaces.set(font.id, loadedFaces);
    await document.fonts.ready;
    return loadedFaces.length > 0 ? 'registered' : 'failed';
  } catch (err) {
    console.warn(`Failed to register font "${font.displayName}":`, err);
    return 'failed';
  }
}

export function unregisterFontFromBrowser(fontId: string): void {
  if (typeof document === 'undefined' || !document.fonts) return;
  const faces = registeredFontFaces.get(fontId);
  if (faces) {
    for (const face of faces) {
      try {
        document.fonts.delete(face);
      } catch {
        // Ignore
      }
    }
    registeredFontFaces.delete(fontId);
  }
}

export async function ensureFontsLoaded(fontFamilies: string[]): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const loads = fontFamilies.map(async (family) => {
    try {
      await Promise.allSettled([
        document.fonts.load(`400 32px "${family}"`, 'বাংলা যুক্তাক্ষর পরীক্ষা'),
        document.fonts.load(`700 32px "${family}"`, 'বাংলা যুক্তাক্ষর পরীক্ষা'),
      ]);
    } catch {
      // Fallback gracefully if a system font is absent
    }
  });
  await Promise.allSettled(loads);
  await document.fonts.ready;
}

interface FontState {
  fonts: FontRecord[];
  loadedFontIds: string[];
  failedFontIds: string[];
  isLoading: boolean;

  initFonts: () => Promise<void>;
  uploadFonts: (
    files: File[],
    maxSizeMB?: number
  ) => Promise<{ uploaded: FontRecord[]; errors: string[] }>;
  importFontRecord: (font: FontRecord) => Promise<boolean>;
  renameFont: (id: string, displayName: string) => Promise<void>;
  setDefaultFont: (id: string) => Promise<void>;
  deleteFont: (id: string) => Promise<void>;
  getFontById: (id?: string) => FontRecord | undefined;
  getFontByFamily: (family: string) => FontRecord | undefined;
  getDefaultFontFamily: () => string;
}

export const useFontStore = create<FontState>((set, get) => ({
  fonts: [],
  loadedFontIds: [],
  failedFontIds: [],
  isLoading: false,

  initFonts: async () => {
    set({ isLoading: true });
    try {
      const stored = await db.fonts.orderBy('createdAt').reverse().toArray();
      const loadedIds: string[] = [];
      const failedIds: string[] = [];

      for (const font of stored) {
        const status = await registerFontInBrowser(font);
        if (status === 'registered') loadedIds.push(font.id);
        else if (status === 'failed') failedIds.push(font.id);
        // 'unavailable': no FontFace API here — neither loaded nor failed.
      }

      set({
        fonts: stored,
        loadedFontIds: loadedIds,
        failedFontIds: failedIds,
        isLoading: false,
      });
    } catch {
      set({ isLoading: false });
    }
  },

  uploadFonts: async (files, maxSizeMB = 25) => {
    const uploaded: FontRecord[] = [];
    const loadedNow: string[] = [];
    const { fontFiles, errors } = await extractFontFilesFromUploads(files);

    for (const file of fontFiles) {
      const validation = await validateFontFile(file, maxSizeMB);
      if (!validation.valid || !validation.format) {
        errors.push(`${file.name}: ${validation.error || 'Invalid font file'}`);
        continue;
      }

      const baseFamily = sanitizeFontFamilyName(file.name);
      const uniqueSuffix = generateId('').slice(0, 4);
      const familyName = `${baseFamily}_${uniqueSuffix}`;
      const displayName = baseFamily;

      const record: FontRecord = {
        id: generateId('font'),
        familyName,
        displayName,
        fileName: file.name,
        format: validation.format,
        fileSize: file.size,
        blob: file,
        isDefault: get().fonts.length === 0 && uploaded.length === 0,
        createdAt: Date.now(),
      };

      const status = await registerFontInBrowser(record);
      if (status === 'failed') {
        errors.push(`${file.name}: Browser could not decode or load this font file.`);
        continue;
      }

      try {
        await db.fonts.put(record);
      } catch {
        errors.push(`${file.name}: Loaded for this session, but IndexedDB persistence failed.`);
      }

      uploaded.push(record);
      if (status === 'registered') loadedNow.push(record.id);
    }

    if (uploaded.length > 0) {
      set((s) => ({
        fonts: [...uploaded, ...s.fonts],
        loadedFontIds: [...s.loadedFontIds, ...loadedNow],
      }));
    }

    return { uploaded, errors };
  },

  importFontRecord: async (font) => {
    const existing = get().fonts.find((f) => f.id === font.id || f.familyName === font.familyName);
    if (existing) return true;

    const status = await registerFontInBrowser(font);
    if (status === 'failed') return false;
    try {
      await db.fonts.put(font);
    } catch {
      // Session-only fallback
    }
    set((s) => ({
      fonts: [font, ...s.fonts],
      loadedFontIds: status === 'registered' ? [...s.loadedFontIds, font.id] : s.loadedFontIds,
    }));
    return true;
  },

  renameFont: async (id, displayName) => {
    const trimmed = displayName.trim();
    if (!trimmed) return;
    set((s) => ({
      fonts: s.fonts.map((f) => (f.id === id ? { ...f, displayName: trimmed } : f)),
    }));
    try {
      await db.fonts.update(id, { displayName: trimmed });
    } catch {
      // Ignore
    }
  },

  setDefaultFont: async (id) => {
    set((s) => ({
      fonts: s.fonts.map((f) => ({ ...f, isDefault: f.id === id })),
    }));
    try {
      const all = await db.fonts.toArray();
      await Promise.all(all.map((f) => db.fonts.update(f.id, { isDefault: f.id === id })));
    } catch {
      // Ignore
    }
  },

  deleteFont: async (id) => {
    unregisterFontFromBrowser(id);
    set((s) => ({
      fonts: s.fonts.filter((f) => f.id !== id),
      loadedFontIds: s.loadedFontIds.filter((x) => x !== id),
      failedFontIds: s.failedFontIds.filter((x) => x !== id),
    }));
    try {
      await db.fonts.delete(id);
    } catch {
      // Ignore
    }
  },

  getFontById: (id) => (id ? get().fonts.find((f) => f.id === id) : undefined),
  getFontByFamily: (family) => get().fonts.find((f) => f.familyName === family),
  getDefaultFontFamily: () => {
    const def = get().fonts.find((f) => f.isDefault);
    return def ? def.familyName : 'Noto Sans Bengali';
  },
}));
