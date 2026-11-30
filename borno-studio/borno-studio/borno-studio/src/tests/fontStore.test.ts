import JSZip from 'jszip';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { db } from '@/services/database/db';
import { useFontStore } from '@/stores/useFontStore';
import { useProjectStore } from '@/stores/useProjectStore';
import {
  exportProjectAsZipBlob,
  parseImportedProjectFile,
} from '@/features/project/projectBackup';
import { readBlobAsArrayBuffer } from '@/utils/blob';

function makeFont(name: string, header: number[], mime = 'font/ttf'): File {
  const bytes = new Uint8Array(64);
  header.forEach((b, i) => {
    bytes[i] = b;
  });
  return new File([bytes], name, { type: mime });
}

const TTF = [0x00, 0x01, 0x00, 0x00];
const OTTO = [0x4f, 0x54, 0x54, 0x4f];

describe('useFontStore — upload, reload and backup regressions', () => {
  beforeEach(async () => {
    await db.projects.clear();
    await db.fonts.clear();
    useFontStore.setState({ fonts: [], loadedFontIds: [], failedFontIds: [], isLoading: false });
    await useProjectStore.getState().createNewProject('ফন্ট টেস্ট');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('uploadFonts returns the uploaded records, stores them, and persists them to IndexedDB', async () => {
    const files = [makeFont('One.ttf', TTF), makeFont('Two.otf', OTTO, 'font/otf')];
    const { uploaded, errors } = await useFontStore.getState().uploadFonts(files);

    expect(errors).toEqual([]);
    expect(uploaded).toHaveLength(2);
    expect(new Set(uploaded.map((f) => f.id)).size).toBe(2);
    expect(uploaded.map((f) => f.format).sort()).toEqual(['otf', 'ttf']);

    const inStore = useFontStore.getState().fonts;
    expect(inStore.map((f) => f.id).sort()).toEqual(uploaded.map((f) => f.id).sort());
    expect(await db.fonts.count()).toBe(2);

    // Exactly one default font: the first one uploaded.
    expect(uploaded.filter((f) => f.isDefault)).toHaveLength(1);
    expect(uploaded[0].isDefault).toBe(true);
  });

  it('rejects an invalid font without registering or persisting it', async () => {
    const bad = makeFont('fake.ttf', [0xde, 0xad, 0xbe, 0xef]);
    const { uploaded, errors } = await useFontStore.getState().uploadFonts([bad]);
    expect(uploaded).toHaveLength(0);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('fake.ttf');
    expect(await db.fonts.count()).toBe(0);
    expect(useFontStore.getState().fonts).toHaveLength(0);
  });

  it('reloads uploaded font records from IndexedDB after a simulated refresh', async () => {
    const { uploaded } = await useFontStore
      .getState()
      .uploadFonts([makeFont('Reload.ttf', TTF), makeFont('Reload2.otf', OTTO, 'font/otf')]);

    useFontStore.setState({ fonts: [], loadedFontIds: [], failedFontIds: [] });
    await useFontStore.getState().initFonts();

    const reloaded = useFontStore.getState().fonts;
    expect(reloaded).toHaveLength(2);
    expect(reloaded.map((f) => f.id).sort()).toEqual(uploaded.map((f) => f.id).sort());
    expect(reloaded.map((f) => f.fileName).sort()).toEqual(['Reload.ttf', 'Reload2.otf']);
  });

  it('exports uploaded fonts into a ZIP backup and restores their bytes on import', async () => {
    const { uploaded } = await useFontStore.getState().uploadFonts([makeFont('Backup.ttf', TTF)]);
    expect(uploaded).toHaveLength(1);
    useProjectStore.getState().addFontReference(uploaded[0].id);

    const project = useProjectStore.getState().project;
    const zip = await exportProjectAsZipBlob(project, useFontStore.getState().fonts);
    const restored = await parseImportedProjectFile(
      new File([zip], 'backup.borno.zip', { type: 'application/zip' })
    );

    expect(restored.fonts).toHaveLength(1);
    expect(restored.fonts[0].fileName).toBe('Backup.ttf');
    const bytes = new Uint8Array(await readBlobAsArrayBuffer(restored.fonts[0].blob));
    expect(Array.from(bytes.slice(0, 4))).toEqual(TTF);
    expect(bytes.byteLength).toBe(64);
  });

  it('reports a real FontFace decode failure as an error instead of a successful registration', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    class RejectingFontFace {
      constructor(
        public family: string,
        _source: unknown,
        _descriptors?: unknown
      ) {}
      load(): Promise<RejectingFontFace> {
        return Promise.reject(new Error('decode failed'));
      }
    }
    vi.stubGlobal('FontFace', RejectingFontFace);

    const { uploaded, errors } = await useFontStore.getState().uploadFonts([makeFont('Bad.ttf', TTF)]);
    expect(uploaded).toHaveLength(0);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('could not decode');
    expect(await db.fonts.count()).toBe(0);
    expect(useFontStore.getState().loadedFontIds).toHaveLength(0);
  });

  it('where the FontFace API is unavailable, keeps the font data but does NOT mark it as browser-loaded', async () => {
    vi.stubGlobal('FontFace', undefined);

    const { uploaded, errors } = await useFontStore.getState().uploadFonts([makeFont('NoApi.ttf', TTF)]);
    expect(errors).toEqual([]);
    expect(uploaded).toHaveLength(1);
    expect(await db.fonts.count()).toBe(1);
    expect(useFontStore.getState().fonts).toHaveLength(1);
    expect(useFontStore.getState().loadedFontIds).toHaveLength(0);
    expect(useFontStore.getState().failedFontIds).toHaveLength(0);
  });

  it('extracts and uploads multiple fonts from a ZIP font pack while ignoring __MACOSX metadata', async () => {
    const zip = new JSZip();
    const ttfBytes = new Uint8Array(64);
    TTF.forEach((b, i) => (ttfBytes[i] = b));
    const otfBytes = new Uint8Array(64);
    OTTO.forEach((b, i) => (otfBytes[i] = b));

    zip.file('Unicode/LiAdorNoirrit.ttf', ttfBytes);
    zip.file('Unicode/LiAdorBold.otf', otfBytes);
    zip.file('__MACOSX/._LiAdorNoirrit.ttf', ttfBytes);
    zip.file('README.txt', 'License info');

    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    const zipFile = new File([zipBytes], 'bangla-font-pack.zip', { type: 'application/zip' });

    const { uploaded, errors } = await useFontStore.getState().uploadFonts([zipFile]);
    expect(errors).toEqual([]);
    expect(uploaded).toHaveLength(2);
    expect(uploaded.map((f) => f.fileName).sort()).toEqual([
      'LiAdorBold.otf',
      'LiAdorNoirrit.ttf',
    ]);
  });

  it('reports an error when a ZIP archive contains no supported font files', async () => {
    const zip = new JSZip();
    zip.file('notes.txt', 'no fonts here');
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    const zipFile = new File([zipBytes], 'empty-pack.zip', { type: 'application/zip' });

    const { uploaded, errors } = await useFontStore.getState().uploadFonts([zipFile]);
    expect(uploaded).toHaveLength(0);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('No supported font files');
  });

  it('applies a custom font to all subtitles, preserves it on preset apply, and cleans up on delete', async () => {
    const { uploaded } = await useFontStore.getState().uploadFonts([makeFont('CustomFace.ttf', TTF)]);
    const font = uploaded[0];
    const store = useProjectStore.getState();

    const s1 = store.addSubtitle({ text: 'প্রথম সাবটাইটেল', startTime: 0, endTime: 2 });
    const s2 = store.addSubtitle({ text: 'দ্বিতীয় সাবটাইটেল', startTime: 2.5, endTime: 5 });
    store.updateWordStyle(s1.id, 0, { fontFamily: font.familyName, fontId: font.id });

    store.applyFontToAllSubtitles(font.familyName, font.id);
    let proj = useProjectStore.getState().project;
    expect(proj.settings.defaultFontFamily).toBe(font.familyName);
    expect(proj.subtitles.every((s) => s.style.fontFamily === font.familyName)).toBe(true);

    // Applying a preset with preserveFont=true keeps the custom font intact
    store.selectSubtitle(s1.id);
    store.applyStyleToSelected(
      { ...s1.style, fontFamily: 'Noto Sans Bengali', fontId: undefined, textColor: '#facc15' },
      undefined,
      'preset_test',
      true
    );
    proj = useProjectStore.getState().project;
    const updatedS1 = proj.subtitles.find((s) => s.id === s1.id)!;
    expect(updatedS1.style.textColor).toBe('#facc15');
    expect(updatedS1.style.fontFamily).toBe(font.familyName);
    expect(updatedS1.style.fontId).toBe(font.id);

    // Deleting the custom font clears stale references gracefully
    store.clearDeletedFontReferences(font.id, 'Noto Sans Bengali', undefined);
    proj = useProjectStore.getState().project;
    expect(proj.settings.defaultFontFamily).toBe('Noto Sans Bengali');
    expect(proj.subtitles.find((s) => s.id === s2.id)!.style.fontFamily).toBe('Noto Sans Bengali');
    expect(proj.subtitles.find((s) => s.id === s1.id)!.wordStyles[0].fontFamily).toBeUndefined();
  });
});
