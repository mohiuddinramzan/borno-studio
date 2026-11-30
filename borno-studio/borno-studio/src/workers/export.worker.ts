/// <reference lib="webworker" />
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import type { FFmpegCapabilityReport } from '@/types';

interface TranscodeMessage {
  type: 'transcode-mp4';
  inputBuffer: ArrayBuffer;
  inputExt: string;
  quality: 'high' | 'medium' | 'fast';
  fps: number;
  includeAudio: boolean;
}

interface BurnAssMessage {
  type: 'burn-ass';
  videoBuffer: ArrayBuffer;
  videoExt: string;
  assContent: string;
  fonts: Array<{ fileName: string; buffer: ArrayBuffer }>;
  width: number;
  height: number;
  fps: number;
  quality: 'high' | 'medium' | 'fast';
  includeAudio: boolean;
}

interface ProbeMessage {
  type: 'probe';
}

type WorkerRequest = TranscodeMessage | BurnAssMessage | ProbeMessage;

let ffmpeg: FFmpeg | null = null;
let loadedSource: 'local' | 'cdn' | null = null;
let cachedCapabilities: FFmpegCapabilityReport | null = null;

/**
 * Pure parser for FFmpeg `-encoders` and `-filters` output.
 * Verifies actual codec and filter support without hardcoding results.
 */
export function parseFFmpegCapabilities(
  encodersLog: string,
  filtersLog: string
): Pick<FFmpegCapabilityReport, 'hasH264' | 'hasAac' | 'hasAss'> {
  const hasH264 = /^\s*V[A-Z.]{5}\s+libx264\b/m.test(encodersLog);
  const hasAac = /^\s*A[A-Z.]{5}\s+aac\b/m.test(encodersLog);
  const hasAss = /^\s*[T.S.C.]{3}\s+(ass|subtitles)\b/m.test(filtersLog);
  return { hasH264, hasAac, hasAss };
}

async function tryLoadFromBase(ff: FFmpeg, baseURL: string): Promise<boolean> {
  try {
    const jsCheck = await fetch(`${baseURL}/ffmpeg-core.js`, { method: 'HEAD' });
    if (!jsCheck.ok) return false;
    const coreURL = await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript');
    const wasmURL = await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm');
    await ff.load({ coreURL, wasmURL });
    return true;
  } catch {
    return false;
  }
}

async function ensureLoaded(): Promise<{ ff: FFmpeg; source: 'local' | 'cdn' }> {
  if (ffmpeg && loadedSource) {
    return { ff: ffmpeg, source: loadedSource };
  }

  const ff = new FFmpeg();
  ff.on('progress', ({ progress }) => {
    const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
    self.postMessage({ type: 'progress', percent: pct });
  });

  // 1. Prefer self-hosted local assets in /ffmpeg/ for 100% offline / Termux reliability
  const origin = self.location?.origin || '';
  if (origin && origin !== 'null') {
    const localBase = `${origin}/ffmpeg`;
    if (await tryLoadFromBase(ff, localBase)) {
      ffmpeg = ff;
      loadedSource = 'local';
      return { ff, source: 'local' };
    }
  }

  // 2. Fallback to CDN when online
  const cdnBase = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
  try {
    const coreURL = await toBlobURL(`${cdnBase}/ffmpeg-core.js`, 'text/javascript');
    const wasmURL = await toBlobURL(`${cdnBase}/ffmpeg-core.wasm`, 'application/wasm');
    await ff.load({ coreURL, wasmURL });
    ffmpeg = ff;
    loadedSource = 'cdn';
    return { ff, source: 'cdn' };
  } catch (err) {
    throw new Error(
      `FFmpeg.wasm core could not be loaded from local /ffmpeg/ or CDN. For offline/Termux MP4 export, run "npm run setup:ffmpeg" after npm install. (${err instanceof Error ? err.message : String(err)})`
    );
  }
}

async function probeActualCapabilities(): Promise<FFmpegCapabilityReport> {
  if (cachedCapabilities) return cachedCapabilities;

  try {
    const { ff, source } = await ensureLoaded();

    const encoderLogs: string[] = [];
    const onEncLog = ({ message }: { message: string }) => encoderLogs.push(message);
    ff.on('log', onEncLog);
    await ff.exec(['-hide_banner', '-encoders']);
    ff.off('log', onEncLog);

    const filterLogs: string[] = [];
    const onFiltLog = ({ message }: { message: string }) => filterLogs.push(message);
    ff.on('log', onFiltLog);
    await ff.exec(['-hide_banner', '-filters']);
    ff.off('log', onFiltLog);

    const parsed = parseFFmpegCapabilities(encoderLogs.join('\n'), filterLogs.join('\n'));
    cachedCapabilities = {
      available: true,
      source,
      ...parsed,
    };
    return cachedCapabilities;
  } catch (err) {
    return {
      available: false,
      source: 'unavailable',
      hasH264: false,
      hasAac: false,
      hasAss: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function safeDelete(ff: FFmpeg, path: string) {
  try {
    await ff.deleteFile(path);
  } catch {
    // Ignore missing temp files
  }
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'probe') {
    const report = await probeActualCapabilities();
    self.postMessage({ type: 'probe-result', report });
    return;
  }

  if (msg.type === 'transcode-mp4') {
    const inName = `input.${msg.inputExt || 'webm'}`;
    const outName = 'output.mp4';
    try {
      const report = await probeActualCapabilities();
      if (!report.available) {
        throw new Error(report.error || 'FFmpeg.wasm is unavailable.');
      }
      if (!report.hasH264) {
        throw new Error('Loaded FFmpeg.wasm build does not include the libx264 (H.264) encoder.');
      }
      if (msg.includeAudio && !report.hasAac) {
        throw new Error('Loaded FFmpeg.wasm build does not include the AAC audio encoder.');
      }

      const { ff } = await ensureLoaded();
      await ff.writeFile(inName, new Uint8Array(msg.inputBuffer));

      const crf = msg.quality === 'high' ? '18' : msg.quality === 'medium' ? '23' : '28';
      const preset = msg.quality === 'high' ? 'medium' : msg.quality === 'medium' ? 'fast' : 'ultrafast';

      const args = [
        '-y',
        '-i',
        inName,
        '-c:v',
        'libx264',
        '-preset',
        preset,
        '-crf',
        crf,
        '-pix_fmt',
        'yuv420p',
        '-r',
        String(msg.fps),
        '-movflags',
        '+faststart',
      ];

      if (msg.includeAudio) {
        args.push('-c:a', 'aac', '-b:a', '128k', '-ac', '2');
      } else {
        args.push('-an');
      }

      args.push(outName);

      const exitCode = await ff.exec(args);
      if (exitCode !== 0) {
        throw new Error(`FFmpeg H.264/AAC MP4 transcode failed with exit code ${exitCode}.`);
      }

      const data = await ff.readFile(outName);
      const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      self.postMessage(
        { type: 'done', buffer, mimeType: 'video/mp4', source: report.source },
        [buffer]
      );
    } catch (err) {
      self.postMessage({
        type: 'error',
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      if (ffmpeg) {
        await safeDelete(ffmpeg, inName);
        await safeDelete(ffmpeg, outName);
      }
    }
    return;
  }

  if (msg.type === 'burn-ass') {
    const inName = `source.${msg.videoExt || 'mp4'}`;
    const assName = 'subtitles.ass';
    const outName = 'output.mp4';
    const writtenFonts: string[] = [];

    try {
      const report = await probeActualCapabilities();
      if (!report.available) {
        throw new Error(report.error || 'FFmpeg.wasm is unavailable.');
      }
      if (!report.hasAss) {
        throw new Error(
          'The loaded FFmpeg.wasm build does not include the libass/subtitles filter. Use "Auto (Canvas2D + FFmpeg.wasm MP4)" for full Bengali font & animation rendering.'
        );
      }
      if (!report.hasH264) {
        throw new Error('Loaded FFmpeg.wasm build does not include the libx264 (H.264) encoder.');
      }
      if (msg.includeAudio && !report.hasAac) {
        throw new Error('Loaded FFmpeg.wasm build does not include the AAC audio encoder.');
      }

      const { ff } = await ensureLoaded();
      await ff.writeFile(inName, new Uint8Array(msg.videoBuffer));
      await ff.writeFile(assName, new TextEncoder().encode(msg.assContent));

      try {
        await ff.createDir('/fonts');
      } catch {
        // Directory may already exist
      }
      for (const f of msg.fonts) {
        const fontPath = `/fonts/${f.fileName}`;
        await ff.writeFile(fontPath, new Uint8Array(f.buffer));
        writtenFonts.push(fontPath);
      }

      const crf = msg.quality === 'high' ? '18' : msg.quality === 'medium' ? '23' : '28';
      const preset = msg.quality === 'high' ? 'medium' : 'fast';
      const vf = `scale=${msg.width}:${msg.height}:force_original_aspect_ratio=decrease,pad=${msg.width}:${msg.height}:(ow-iw)/2:(oh-ih)/2,ass=${assName}:fontsdir=/fonts`;

      const args = [
        '-y',
        '-i',
        inName,
        '-vf',
        vf,
        '-c:v',
        'libx264',
        '-preset',
        preset,
        '-crf',
        crf,
        '-pix_fmt',
        'yuv420p',
        '-r',
        String(msg.fps),
        '-movflags',
        '+faststart',
      ];

      if (msg.includeAudio) {
        args.push('-c:a', 'aac', '-b:a', '128k');
      } else {
        args.push('-an');
      }

      args.push(outName);

      const exitCode = await ff.exec(args);
      if (exitCode !== 0) {
        throw new Error(`FFmpeg libass burn-in failed with exit code ${exitCode}.`);
      }

      const data = await ff.readFile(outName);
      const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      self.postMessage(
        { type: 'done', buffer, mimeType: 'video/mp4', source: report.source },
        [buffer]
      );
    } catch (err) {
      self.postMessage({
        type: 'error',
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      if (ffmpeg) {
        await safeDelete(ffmpeg, inName);
        await safeDelete(ffmpeg, assName);
        await safeDelete(ffmpeg, outName);
        for (const fp of writtenFonts) {
          await safeDelete(ffmpeg, fp);
        }
      }
    }
  }
};
