import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '@/services/database/db';
import { useProjectStore } from '@/stores/useProjectStore';
import { useFontStore } from '@/stores/useFontStore';
import { BUILT_IN_PRESETS } from '@/features/presets/builtInPresets';
import { evaluateSubtitleAnimation } from '@/features/animation/animationEngine';
import { resolveSafeLetterSpacing } from '@/services/rendering/subtitleRenderer';
import { generateAssContent, generateSrtContent } from '@/services/export/assGenerator';
import { parseFFmpegCapabilities } from '@/workers/export.worker';
import {
  exportProjectAsJSONBlob,
  exportProjectAsZipBlob,
  parseImportedProjectFile,
} from '@/features/project/projectBackup';
import { startVideoExport } from '@/services/export/exportEngine';
import {
  estimateExportMemoryMB,
  splitBengaliGraphemes,
  validateFontFile,
  validateVideoFile,
} from '@/utils/validation';

function makeFontFileWithHeader(name: string, headerBytes: number[], mime: string): File {
  const bytes = new Uint8Array(64);
  headerBytes.forEach((b, i) => {
    bytes[i] = b;
  });
  return new File([bytes], name, { type: mime });
}

describe('Borno Studio — Core Engine, Font, Animation & Export Suite', () => {
  beforeEach(async () => {
    await db.projects.clear();
    await db.videos.clear();
    await db.fonts.clear();
    await db.presets.clear();
    useFontStore.setState({ fonts: [], loadedFontIds: [], failedFontIds: [], isLoading: false });
    await useProjectStore.getState().createNewProject('টেস্ট প্রজেক্ট');
  });

  it('1. creates, saves, and reopens a project in IndexedDB', async () => {
    const store = useProjectStore.getState();
    const proj = await store.createNewProject('আমার প্রথম ভিডিও');
    store.addSubtitle({ text: 'নিহান আজ নতুন এক অভিযানে যাচ্ছে!', startTime: 0.5, endTime: 3.0 });
    await useProjectStore.getState().saveProjectNow();

    await useProjectStore.getState().createNewProject('দ্বিতীয় প্রজেক্ট');
    expect(useProjectStore.getState().project.name).toBe('দ্বিতীয় প্রজেক্ট');

    await useProjectStore.getState().openProject(proj.id);
    const reopened = useProjectStore.getState().project;
    expect(reopened.id).toBe(proj.id);
    expect(reopened.subtitles).toHaveLength(1);
    expect(reopened.subtitles[0].text).toBe('নিহান আজ নতুন এক অভিযানে যাচ্ছে!');
  });

  it('2. validates supported & unsupported video files', () => {
    const mp4 = new File([new Uint8Array(1024)], 'clip.mp4', { type: 'video/mp4' });
    expect(validateVideoFile(mp4).valid).toBe(true);

    const exe = new File([new Uint8Array(1024)], 'malware.exe', { type: 'application/octet-stream' });
    const res = validateVideoFile(exe);
    expect(res.valid).toBe(false);
    expect(res.error).toContain('Unsupported video format');
  });

  it('3. validates TTF, OTF, WOFF, and WOFF2 Bengali fonts and persists across reload', async () => {
    const ttf = makeFontFileWithHeader('SolaimanLipi.ttf', [0x00, 0x01, 0x00, 0x00], 'font/ttf');
    const otf = makeFontFileWithHeader('Nikosh.otf', [0x4f, 0x54, 0x54, 0x4f], 'font/otf'); // OTTO
    const woff = makeFontFileWithHeader('Kalpurush.woff', [0x77, 0x4f, 0x46, 0x46], 'font/woff'); // wOFF
    const woff2 = makeFontFileWithHeader('HindSiliguri.woff2', [0x77, 0x4f, 0x46, 0x32], 'font/woff2'); // wOF2
    const invalid = makeFontFileWithHeader('fake.ttf', [0xde, 0xad, 0xbe, 0xef], 'font/ttf');

    expect((await validateFontFile(ttf)).valid).toBe(true);
    expect((await validateFontFile(otf)).valid).toBe(true);
    expect((await validateFontFile(woff)).valid).toBe(true);
    expect((await validateFontFile(woff2)).valid).toBe(true);
    expect((await validateFontFile(invalid)).valid).toBe(false);

    const { uploaded, errors } = await useFontStore.getState().uploadFonts([ttf, otf, woff, woff2]);
    expect(errors).toHaveLength(0);
    expect(uploaded).toHaveLength(4);

    // Simulate browser refresh: clear memory store and reload from IndexedDB
    useFontStore.setState({ fonts: [], loadedFontIds: [], failedFontIds: [] });
    await useFontStore.getState().initFonts();
    expect(useFontStore.getState().fonts).toHaveLength(4);
  });

  it('4. protects Bengali conjuncts (যুক্তাক্ষর) from letterSpacing and grapheme splitting', () => {
    // Cinema presets have non-zero letterSpacing; Bengali text MUST resolve to 0px
    expect(resolveSafeLetterSpacing('বাংলা ভাষার সৌন্দর্য ও সঠিক যুক্তাক্ষরের পরীক্ষা।', 1.5, 1)).toBe(0);
    expect(resolveSafeLetterSpacing('Hello World', 1.5, 1)).toBe(1.5);

    const sample = 'যুক্তাক্ষর সৌন্দর্য পরীক্ষা';
    const clusters = splitBengaliGraphemes(sample);
    expect(clusters.join('')).toBe(sample);
    expect(clusters.length).toBeLessThan(sample.length);
  });

  it('5. adds, edits, splits, merges, and validates timing ranges of Bengali subtitles', () => {
    const store = useProjectStore.getState();
    const sub = store.addSubtitle({
      text: 'বাংলা ভাষার সৌন্দর্য ও সঠিক যুক্তাক্ষরের পরীক্ষা।',
      startTime: 1.0,
      endTime: 4.0,
    });

    store.updateSubtitleText(sub.id, 'নিহান আজ নতুন এক অভিযানে যাচ্ছে!');
    expect(useProjectStore.getState().project.subtitles[0].text).toBe('নিহান আজ নতুন এক অভিযানে যাচ্ছে!');

    store.updateSubtitleTiming(sub.id, 3.0, 2.0);
    const updated = useProjectStore.getState().project.subtitles[0];
    expect(updated.endTime).toBeGreaterThan(updated.startTime);

    store.updateSubtitleTiming(sub.id, 1.0, 5.0);
    store.splitSubtitle(sub.id, 3.0);
    expect(useProjectStore.getState().project.subtitles).toHaveLength(2);

    const [s1, s2] = useProjectStore.getState().project.subtitles;
    store.mergeSubtitles(s1.id, s2.id);
    expect(useProjectStore.getState().project.subtitles).toHaveLength(1);
  });

  it('6. applies built-in presets (20+) and supports word-level styling + 50+ Undo/Redo', () => {
    expect(BUILT_IN_PRESETS.length).toBeGreaterThanOrEqual(20);
    const store = useProjectStore.getState();
    const sub = store.addSubtitle({ text: 'বাংলা যুক্তাক্ষর পরীক্ষা', startTime: 0, endTime: 3 });

    const viralPreset = BUILT_IN_PRESETS.find((p) => p.id === 'preset_bold_yellow')!;
    store.applyStyleToSelected(viralPreset.style, viralPreset.animation, viralPreset.id);
    expect(useProjectStore.getState().project.subtitles[0].style.textColor).toBe('#facc15');

    for (let i = 1; i <= 52; i++) {
      useProjectStore.getState().updateSubtitleText(sub.id, `Edit ${i}`);
    }
    expect(useProjectStore.getState().past.length).toBeGreaterThanOrEqual(50);

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project.subtitles[0].text).toBe('Edit 51');
    useProjectStore.getState().redo();
    expect(useProjectStore.getState().project.subtitles[0].text).toBe('Edit 52');
  });

  it('7. evaluates animations deterministically for preview & export parity', () => {
    const start = evaluateSubtitleAnimation(
      { inType: 'fade-in', outType: 'fade-out', duration: 0.5, delay: 0, direction: 'up', intensity: 1 },
      1.0,
      4.0,
      1.0
    );
    expect(start.opacity).toBeCloseTo(0, 2);

    const mid = evaluateSubtitleAnimation(
      { inType: 'fade-in', outType: 'fade-out', duration: 0.5, delay: 0, direction: 'up', intensity: 1 },
      1.0,
      4.0,
      2.5
    );
    expect(mid.opacity).toBeCloseTo(1, 2);

    const pop = evaluateSubtitleAnimation(
      { inType: 'pop-up', outType: 'none', duration: 0.4, delay: 0, direction: 'up', intensity: 1 },
      0,
      3,
      0.1
    );
    expect(pop.scaleX).toBeGreaterThan(0.45);
  });

  it('8. parses real FFmpeg -encoders and -filters logs without hardcoding', () => {
    const sampleEncoders = `
     V..... libx264              libx264 H.264 / AVC / MPEG-4 AVC / MPEG-4 part 10
     A..... aac                  AAC (Advanced Audio Coding)
    `;
    const sampleFiltersNoAss = `
     ... scale             V->V       Scale the input video size
    `;
    const sampleFiltersWithAss = `
     T.. ass               V->V       Render ASS subtitles onto input video using the libass library.
    `;

    const r1 = parseFFmpegCapabilities(sampleEncoders, sampleFiltersNoAss);
    expect(r1).toEqual({ hasH264: true, hasAac: true, hasAss: false });

    const r2 = parseFFmpegCapabilities(sampleEncoders, sampleFiltersWithAss);
    expect(r2).toEqual({ hasH264: true, hasAac: true, hasAss: true });

    const r3 = parseFFmpegCapabilities('V..... libvpx', '');
    expect(r3).toEqual({ hasH264: false, hasAac: false, hasAss: false });
  });

  it('9. exports and imports JSON & ZIP project backups and generates valid SRT/ASS', async () => {
    const store = useProjectStore.getState();
    store.addSubtitle({ text: 'ব্যাকআপ টেস্ট সাবটাইটেল', startTime: 1.25, endTime: 3.75 });
    const ttf = makeFontFileWithHeader('BackupFont.ttf', [0x00, 0x01, 0x00, 0x00], 'font/ttf');
    await useFontStore.getState().uploadFonts([ttf]);
    store.addFontReference(useFontStore.getState().fonts[0].id);

    const proj = useProjectStore.getState().project;
    const allFonts = useFontStore.getState().fonts;

    const jsonBlob = exportProjectAsJSONBlob(proj, allFonts);
    const parsedJson = await parseImportedProjectFile(
      new File([jsonBlob], 'backup.borno.json', { type: 'application/json' })
    );
    expect(parsedJson.project.subtitles[0].text).toBe('ব্যাকআপ টেস্ট সাবটাইটেল');

    const zipBlob = await exportProjectAsZipBlob(proj, allFonts);
    const parsedZip = await parseImportedProjectFile(
      new File([zipBlob], 'backup.borno.zip', { type: 'application/zip' })
    );
    expect(parsedZip.fonts).toHaveLength(1);

    const srt = generateSrtContent(proj.subtitles, proj.tracks);
    expect(srt).toContain('00:00:01,250 --> 00:00:03,750');
    const ass = generateAssContent(proj.subtitles, proj.tracks, 1920, 1080);
    expect(ass).toContain('0:00:01.25,0:00:03.75');
  });

  it('10. enforces clear errors when video is missing & estimates mobile export RAM', async () => {
    expect(estimateExportMemoryMB(1920, 1080, 60, 'high')).toBeGreaterThan(
      estimateExportMemoryMB(1280, 720, 10, 'fast')
    );

    const proj = useProjectStore.getState().project;
    const job = startVideoExport({
      project: proj,
      videoUrl: null,
      fonts: [],
      config: {
        resolution: '720p',
        fps: 30,
        quality: 'fast',
        includeAudio: true,
        includeSubtitles: true,
        strategy: 'auto',
        allowWebmFallback: false,
      },
      onProgress: () => undefined,
    });
    const res = await job.promise;
    expect(res.stage).toBe('error');
    expect(res.error).toContain('No video is loaded');
  });
});
