import type {
  ExportConfig,
  ExportProgress,
  FFmpegCapabilityReport,
  FontRecord,
  ProjectRecord,
} from '@/types';
import { ensureFontsLoaded } from '@/stores/useFontStore';
import { renderSubtitlesOnCanvas } from '@/services/rendering/subtitleRenderer';
import { resolveCanvasDimensions } from '@/services/video/videoService';
import { generateAssContent } from '@/services/export/assGenerator';
import { estimateExportMemoryMB, isLikelyMobileDevice } from '@/utils/validation';
import { readBlobAsArrayBuffer } from '@/utils/blob';

export interface ExportCapabilities {
  supportsMediaRecorder: boolean;
  supportsNativeMp4Recording: boolean;
  supportsWebmRecording: boolean;
  supportsWebAudio: boolean;
  supportsWebWorkers: boolean;
  supportsSharedArrayBuffer: boolean;
  preferredMp4Mime: string | null;
  preferredRecorderMime: string | null;
}

export function detectExportCapabilities(): ExportCapabilities {
  const supportsMediaRecorder = typeof MediaRecorder !== 'undefined';
  const mp4Candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=h264,aac',
    'video/mp4',
  ];
  const webmCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];

  const supportedMp4 = supportsMediaRecorder
    ? mp4Candidates.find((m) => MediaRecorder.isTypeSupported(m)) || null
    : null;
  const supportedWebm = supportsMediaRecorder
    ? webmCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || null
    : null;

  return {
    supportsMediaRecorder,
    supportsNativeMp4Recording: Boolean(supportedMp4),
    supportsWebmRecording: Boolean(supportedWebm),
    supportsWebAudio:
      typeof window !== 'undefined' &&
      (typeof AudioContext !== 'undefined' ||
        typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext !== 'undefined'),
    supportsWebWorkers: typeof Worker !== 'undefined',
    supportsSharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
    preferredMp4Mime: supportedMp4,
    preferredRecorderMime: supportedMp4 || supportedWebm,
  };
}

/**
 * Probes actual FFmpeg.wasm encoder & filter capabilities in a short-lived Web Worker.
 */
export function probeFFmpegCapabilities(timeoutMs = 15000): Promise<FFmpegCapabilityReport> {
  if (typeof Worker === 'undefined') {
    return Promise.resolve({
      available: false,
      source: 'unavailable',
      hasH264: false,
      hasAac: false,
      hasAss: false,
      error: 'Web Workers are not supported in this browser.',
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    const worker = new Worker(new URL('../../workers/export.worker.ts', import.meta.url), {
      type: 'module',
    });

    const finish = (report: FFmpegCapabilityReport) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.terminate();
      resolve(report);
    };

    const timer = window.setTimeout(() => {
      finish({
        available: false,
        source: 'unavailable',
        hasH264: false,
        hasAac: false,
        hasAss: false,
        error: 'Timed out while probing FFmpeg.wasm capabilities.',
      });
    }, timeoutMs);

    worker.onmessage = (e: MessageEvent) => {
      if (e.data?.type === 'probe-result' && e.data.report) {
        finish(e.data.report as FFmpegCapabilityReport);
      }
    };

    worker.onerror = (err) => {
      finish({
        available: false,
        source: 'unavailable',
        hasH264: false,
        hasAac: false,
        hasAss: false,
        error: err.message || 'Failed to initialize FFmpeg.wasm worker.',
      });
    };

    worker.postMessage({ type: 'probe' });
  });
}

export interface ExportJobHandle {
  cancel: () => void;
  promise: Promise<ExportProgress>;
}

/**
 * Starts a real browser-based video export with permanently burned-in Bengali subtitles.
 * Strictly enforces MP4 (H.264 + AAC) output unless `config.allowWebmFallback` is explicitly enabled.
 */
export function startVideoExport(params: {
  project: ProjectRecord;
  videoUrl: string | null;
  videoBlob?: Blob | null;
  fonts: FontRecord[];
  config: ExportConfig;
  onProgress: (progress: ExportProgress) => void;
}): ExportJobHandle {
  const controller = new AbortController();
  let activeWorker: Worker | null = null;

  const cancel = () => {
    controller.abort();
    if (activeWorker) {
      activeWorker.terminate();
      activeWorker = null;
    }
  };

  const run = async (): Promise<ExportProgress> => {
    const warnings: string[] = [];
    const emit = (patch: Partial<ExportProgress>): ExportProgress => {
      const state: ExportProgress = {
        stage: patch.stage ?? 'idle',
        percent: patch.percent ?? 0,
        message: patch.message ?? '',
        engineUsed: patch.engineUsed,
        warnings: [...warnings, ...(patch.warnings ?? [])],
        error: patch.error,
        outputUrl: patch.outputUrl,
        outputFileName: patch.outputFileName,
        outputMimeType: patch.outputMimeType,
        outputSize: patch.outputSize,
      };
      params.onProgress(state);
      return state;
    };

    try {
      // 1. Validate project & video
      emit({ stage: 'validating', percent: 2, message: 'Validating project and source video...' });
      if (!params.videoUrl) {
        throw new Error('No video is loaded in this project. Please import a video before exporting.');
      }
      if (controller.signal.aborted) {
        return emit({ stage: 'cancelled', percent: 0, message: 'Export cancelled.' });
      }

      const caps = detectExportCapabilities();
      if (!caps.supportsMediaRecorder && params.config.strategy !== 'ffmpeg-libass') {
        throw new Error(
          'This browser does not support MediaRecorder for canvas compositing. Please use a modern Chromium, Firefox, or Safari browser.'
        );
      }

      // 2. Wait for all required Bengali fonts before rendering
      emit({ stage: 'loading-fonts', percent: 6, message: 'Loading Bengali fonts...' });
      const usedFamilies = Array.from(
        new Set([
          ...params.project.subtitles.map((s) => s.style.fontFamily),
          ...params.project.subtitles.flatMap((s) => s.wordStyles.map((w) => w.fontFamily)),
        ].filter((f): f is string => Boolean(f)))
      );
      await ensureFontsLoaded(usedFamilies);

      const availableFontIds = new Set(params.fonts.map((f) => f.id));
      const missingFonts = params.project.subtitles
        .filter((s) => s.style.fontId && !availableFontIds.has(s.style.fontId))
        .map((s) => s.style.fontFamily);
      if (missingFonts.length > 0) {
        warnings.push(
          `Some referenced custom fonts are missing (${Array.from(new Set(missingFonts)).join(', ')}); system Bengali fallback will be used.`
        );
      }

      if (controller.signal.aborted) {
        return emit({ stage: 'cancelled', percent: 0, message: 'Export cancelled.' });
      }

      // 3. Determine target resolution & Android memory pre-flight check
      const srcW = params.project.videoMeta?.width || 1280;
      const srcH = params.project.videoMeta?.height || 720;
      const srcDur = params.project.videoMeta?.duration || 10;
      const targetHeight =
        params.config.resolution === '1080p'
          ? 1080
          : params.config.resolution === '720p'
            ? 720
            : srcH;
      const { width, height } = resolveCanvasDimensions(
        params.project.settings.aspectRatio,
        srcW,
        srcH,
        targetHeight
      );

      const estMemMB = estimateExportMemoryMB(width, height, srcDur, params.config.quality);
      if (isLikelyMobileDevice() && estMemMB > 320) {
        warnings.push(
          `Estimated export memory (~${estMemMB} MB) is high for mobile browsers. If export fails, switch to 720p / 30fps / Fast quality.`
        );
      }

      const safeFileBase = (params.project.name || 'borno-studio-video')
        .replace(/[^a-zA-Z0-9\u0980-\u09FF_-]+/g, '_')
        .slice(0, 60);

      // Optional explicit FFmpeg.wasm libass path
      if (params.config.strategy === 'ffmpeg-libass') {
        if (!params.videoBlob || !caps.supportsWebWorkers) {
          throw new Error('FFmpeg.wasm libass mode requires Web Workers and a local video Blob.');
        }
        emit({
          stage: 'initializing-engine',
          percent: 12,
          message: 'Initializing FFmpeg.wasm (libass) worker...',
          engineUsed: 'FFmpeg.wasm (libass)',
        });
        const assContent = params.config.includeSubtitles
          ? generateAssContent(params.project.subtitles, params.project.tracks, width, height)
          : '';
        const fontBuffers = await Promise.all(
          params.fonts.map(async (f) => ({
            fileName: f.fileName,
            buffer: await readBlobAsArrayBuffer(f.blob),
          }))
        );
        const videoBuffer = await readBlobAsArrayBuffer(params.videoBlob);
        const ext = params.project.videoMeta?.fileName.split('.').pop()?.toLowerCase() || 'mp4';

        const transferables: Transferable[] = [
          videoBuffer,
          ...fontBuffers.map((fb) => fb.buffer),
        ];

        const result = await runWorkerJob(
          {
            type: 'burn-ass',
            videoBuffer,
            videoExt: ext,
            assContent,
            fonts: fontBuffers,
            width,
            height,
            fps: params.config.fps,
            quality: params.config.quality,
            includeAudio: params.config.includeAudio,
          },
          transferables,
          controller.signal,
          (w) => {
            activeWorker = w;
          },
          (pct) =>
            emit({
              stage: 'encoding',
              percent: 15 + Math.round(pct * 0.82),
              message: `Burning subtitles & encoding MP4 (${pct}%)...`,
              engineUsed: 'FFmpeg.wasm (libass)',
            })
        );

        const outBlob = new Blob([result.buffer], { type: 'video/mp4' });
        const outUrl = URL.createObjectURL(outBlob);
        return emit({
          stage: 'completed',
          percent: 100,
          message: 'MP4 (H.264 + AAC) export completed!',
          engineUsed: `FFmpeg.wasm libass (${result.source || 'wasm'})`,
          outputUrl: outUrl,
          outputFileName: `${safeFileBase}.mp4`,
          outputMimeType: 'video/mp4',
          outputSize: outBlob.size,
        });
      }

      // 4. Primary Preview-Matched Compositor Pipeline (Canvas2D + Web Audio + MediaRecorder)
      emit({
        stage: 'preparing',
        percent: 10,
        message: `Preparing ${width}×${height} @ ${params.config.fps}fps compositor...`,
        engineUsed: 'Canvas2D Compositor + FFmpeg.wasm H.264/AAC',
      });

      const recorded = await recordCompositedVideo({
        videoUrl: params.videoUrl,
        width,
        height,
        fps: params.config.fps,
        quality: params.config.quality,
        includeAudio: params.config.includeAudio,
        includeSubtitles: params.config.includeSubtitles,
        project: params.project,
        mimeType: caps.preferredRecorderMime || 'video/webm',
        signal: controller.signal,
        onAudioWarning: (msg) => warnings.push(msg),
        onFrameProgress: (pct) => {
          emit({
            stage: 'rendering',
            percent: 12 + Math.round(pct * 0.53), // 12% -> 65%
            message: `Rendering video & Bengali subtitles (${pct}%)...`,
            engineUsed: 'Canvas2D Compositor',
          });
        },
      });

      if (controller.signal.aborted) {
        return emit({ stage: 'cancelled', percent: 0, message: 'Export cancelled.' });
      }

      const isAlreadyMp4 = recorded.mimeType.toLowerCase().includes('mp4');

      // 5. Native MP4 shortcut when explicitly selected AND browser actually produced MP4
      if (params.config.strategy === 'canvas-native') {
        if (isAlreadyMp4) {
          const outUrl = URL.createObjectURL(recorded.blob);
          return emit({
            stage: 'completed',
            percent: 100,
            message: 'MP4 export completed (native browser encoder).',
            engineUsed: 'Canvas2D + Native MP4 MediaRecorder',
            outputUrl: outUrl,
            outputFileName: `${safeFileBase}.mp4`,
            outputMimeType: 'video/mp4',
            outputSize: recorded.blob.size,
          });
        }
        if (!params.config.allowWebmFallback) {
          throw new Error(
            'Native MP4 recording is not supported by this browser. Switch Export Strategy to "Auto (Canvas2D + FFmpeg.wasm MP4)" for genuine H.264/AAC MP4 output, or explicitly enable WebM fallback.'
          );
        }
        warnings.push('Exported as WebM because WebM fallback was explicitly enabled.');
        const outUrl = URL.createObjectURL(recorded.blob);
        return emit({
          stage: 'completed',
          percent: 100,
          message: 'Export completed (WebM fallback).',
          engineUsed: 'Canvas2D + MediaRecorder (WebM)',
          outputUrl: outUrl,
          outputFileName: `${safeFileBase}.webm`,
          outputMimeType: recorded.mimeType,
          outputSize: recorded.blob.size,
        });
      }

      // 6. Transcode to guaranteed standard H.264 + AAC MP4 in Web Worker via FFmpeg.wasm
      if (!caps.supportsWebWorkers) {
        if (isAlreadyMp4) {
          const outUrl = URL.createObjectURL(recorded.blob);
          return emit({
            stage: 'completed',
            percent: 100,
            message: 'MP4 export completed (native browser encoder).',
            engineUsed: 'Canvas2D + Native MP4 MediaRecorder',
            outputUrl: outUrl,
            outputFileName: `${safeFileBase}.mp4`,
            outputMimeType: 'video/mp4',
            outputSize: recorded.blob.size,
          });
        }
        throw new Error(
          'Web Workers are required for FFmpeg.wasm H.264/AAC MP4 transcoding in this browser.'
        );
      }

      try {
        emit({
          stage: 'encoding',
          percent: 68,
          message: 'Transcoding to H.264 / AAC MP4 in Web Worker...',
          engineUsed: 'Canvas2D + FFmpeg.wasm (H.264/AAC)',
        });

        const rawBuffer = await readBlobAsArrayBuffer(recorded.blob);
        const inExt = isAlreadyMp4 ? 'mp4' : 'webm';

        // Transfer rawBuffer directly to worker (zero-copy) to minimize peak Android RAM
        const mp4Result = await runWorkerJob(
          {
            type: 'transcode-mp4',
            inputBuffer: rawBuffer,
            inputExt: inExt,
            quality: params.config.quality,
            fps: params.config.fps,
            includeAudio: params.config.includeAudio,
          },
          [rawBuffer],
          controller.signal,
          (w) => {
            activeWorker = w;
          },
          (pct) => {
            emit({
              stage: 'encoding',
              percent: 68 + Math.round(pct * 0.3), // 68% -> 98%
              message: `Encoding H.264/AAC MP4 (${pct}%)...`,
              engineUsed: 'Canvas2D + FFmpeg.wasm (H.264/AAC)',
            });
          }
        );

        const finalBlob = new Blob([mp4Result.buffer], { type: 'video/mp4' });
        const outUrl = URL.createObjectURL(finalBlob);
        return emit({
          stage: 'completed',
          percent: 100,
          message: 'MP4 (H.264 + AAC) export completed successfully.',
          engineUsed: `Canvas2D + FFmpeg.wasm H.264/AAC (${mp4Result.source || 'wasm'})`,
          outputUrl: outUrl,
          outputFileName: `${safeFileBase}.mp4`,
          outputMimeType: 'video/mp4',
          outputSize: finalBlob.size,
        });
      } catch (ffErr) {
        if (controller.signal.aborted) {
          return emit({ stage: 'cancelled', percent: 0, message: 'Export cancelled.' });
        }

        // If browser natively recorded MP4, we can still deliver valid MP4 with a warning
        if (isAlreadyMp4) {
          warnings.push(
            `FFmpeg.wasm re-encode failed (${ffErr instanceof Error ? ffErr.message : 'worker error'}); delivered browser-native MP4 instead.`
          );
          const nativeUrl = URL.createObjectURL(recorded.blob);
          return emit({
            stage: 'completed',
            percent: 100,
            message: 'MP4 export completed (browser-native MP4 fallback).',
            engineUsed: 'Canvas2D + Native MP4 MediaRecorder',
            outputUrl: nativeUrl,
            outputFileName: `${safeFileBase}.mp4`,
            outputMimeType: 'video/mp4',
            outputSize: recorded.blob.size,
          });
        }

        // STRICT MP4 REQUIREMENT: Never silently return WebM when MP4 was requested!
        if (!params.config.allowWebmFallback) {
          throw new Error(
            `MP4 (H.264 + AAC) export is unavailable: ${ffErr instanceof Error ? ffErr.message : 'FFmpeg.wasm failed'}. To enable offline MP4 export, run "npm run setup:ffmpeg" (or enable "Allow WebM fallback" if you explicitly accept WebM).`
          );
        }

        warnings.push(
          `FFmpeg.wasm failed (${ffErr instanceof Error ? ffErr.message : 'worker error'}). Delivered WebM because WebM fallback was explicitly enabled.`
        );
        const fallbackUrl = URL.createObjectURL(recorded.blob);
        return emit({
          stage: 'completed',
          percent: 100,
          message: 'Exported as WebM (explicit fallback enabled).',
          engineUsed: 'Canvas2D + Browser MediaRecorder (WebM)',
          outputUrl: fallbackUrl,
          outputFileName: `${safeFileBase}.webm`,
          outputMimeType: recorded.mimeType,
          outputSize: recorded.blob.size,
        });
      }
    } catch (err) {
      if (controller.signal.aborted) {
        return emit({ stage: 'cancelled', percent: 0, message: 'Export cancelled.' });
      }
      const msg = err instanceof Error ? err.message : 'Unexpected export error.';
      return emit({ stage: 'error', percent: 0, message: msg, error: msg });
    } finally {
      if (activeWorker) {
        activeWorker.terminate();
        activeWorker = null;
      }
    }
  };

  return { cancel, promise: run() };
}

function runWorkerJob(
  payload: Record<string, unknown>,
  transferables: Transferable[],
  signal: AbortSignal,
  onWorkerCreated: (worker: Worker) => void,
  onProgress: (percent: number) => void
): Promise<{ buffer: ArrayBuffer; mimeType: string; source?: string }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../../workers/export.worker.ts', import.meta.url), {
      type: 'module',
    });
    onWorkerCreated(worker);

    const onAbort = () => {
      worker.terminate();
      reject(new Error('Export cancelled by user.'));
    };
    signal.addEventListener('abort', onAbort, { once: true });

    worker.onmessage = (e: MessageEvent) => {
      const data = e.data;
      if (data.type === 'progress') {
        onProgress(data.percent);
      } else if (data.type === 'done') {
        signal.removeEventListener('abort', onAbort);
        worker.terminate();
        resolve({ buffer: data.buffer, mimeType: data.mimeType, source: data.source });
      } else if (data.type === 'error') {
        signal.removeEventListener('abort', onAbort);
        worker.terminate();
        reject(new Error(data.error));
      }
    };

    worker.onerror = (err) => {
      signal.removeEventListener('abort', onAbort);
      worker.terminate();
      reject(new Error(err.message || 'Export worker crashed.'));
    };

    worker.postMessage(payload, transferables);
  });
}

type VideoWithRVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

async function recordCompositedVideo(opts: {
  videoUrl: string;
  width: number;
  height: number;
  fps: number;
  quality: 'high' | 'medium' | 'fast';
  includeAudio: boolean;
  includeSubtitles: boolean;
  project: ProjectRecord;
  mimeType: string;
  signal: AbortSignal;
  onAudioWarning: (msg: string) => void;
  onFrameProgress: (percent: number) => void;
}): Promise<{ blob: Blob; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video') as VideoWithRVFC;
    video.src = opts.videoUrl;
    video.crossOrigin = 'anonymous';
    video.playsInline = true;
    video.preload = 'auto';
    video.muted = !opts.includeAudio;

    const canvas = document.createElement('canvas');
    canvas.width = opts.width;
    canvas.height = opts.height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      reject(new Error('Could not initialize 2D canvas context for video export.'));
      return;
    }

    let audioCtx: AudioContext | null = null;
    let recorder: MediaRecorder | null = null;
    let combinedStream: MediaStream | null = null;
    let canvasStream: MediaStream | null = null;
    let rafId = 0;
    let rvfcId = 0;
    const chunks: BlobPart[] = [];

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (rvfcId && video.cancelVideoFrameCallback) {
        try {
          video.cancelVideoFrameCallback(rvfcId);
        } catch {
          // Ignore
        }
      }
      if (combinedStream) {
        combinedStream.getTracks().forEach((tr) => tr.stop());
        combinedStream = null;
      }
      if (canvasStream) {
        canvasStream.getTracks().forEach((tr) => tr.stop());
        canvasStream = null;
      }
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore
      }
      // Explicitly release Android GPU canvas backing store
      canvas.width = 0;
      canvas.height = 0;
      if (audioCtx && audioCtx.state !== 'closed') {
        audioCtx.close().catch(() => undefined);
      }
    };

    const onAbort = () => {
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore
        }
      }
      cleanup();
      chunks.length = 0;
      reject(new Error('Export cancelled.'));
    };
    opts.signal.addEventListener('abort', onAbort, { once: true });

    video.onerror = () => {
      opts.signal.removeEventListener('abort', onAbort);
      cleanup();
      reject(new Error('Failed to decode source video during export.'));
    };

    const drawSingleFrame = (mediaTime: number, duration: number) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, opts.width, opts.height);

      const vW = video.videoWidth || opts.width;
      const vH = video.videoHeight || opts.height;
      const scale = Math.min(opts.width / vW, opts.height / vH);
      const drawW = vW * scale;
      const drawH = vH * scale;
      const dx = (opts.width - drawW) / 2;
      const dy = (opts.height - drawH) / 2;
      ctx.drawImage(video, dx, dy, drawW, drawH);

      if (opts.includeSubtitles) {
        renderSubtitlesOnCanvas(
          ctx,
          opts.width,
          opts.height,
          opts.project.subtitles,
          opts.project.tracks,
          mediaTime
        );
      }

      const pct = Math.min(99, Math.round((mediaTime / duration) * 100));
      opts.onFrameProgress(pct);
    };

    video.onloadeddata = async () => {
      try {
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
        // Draw initial frame at t=0 before starting MediaRecorder to avoid black lead-in frames
        drawSingleFrame(0, duration);

        canvasStream = canvas.captureStream(opts.fps);
        const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

        if (opts.includeAudio) {
          try {
            const AudioContextCtor =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (AudioContextCtor) {
              audioCtx = new AudioContextCtor();
              const srcNode = audioCtx.createMediaElementSource(video);
              const destNode = audioCtx.createMediaStreamDestination();
              srcNode.connect(destNode);
              const audioTracks = destNode.stream.getAudioTracks();
              if (audioTracks.length > 0) {
                tracks.push(...audioTracks);
              } else {
                opts.onAudioWarning('No audio tracks detected in Web Audio stream.');
              }
            }
          } catch {
            opts.onAudioWarning(
              'Browser restricted Web Audio capture for this media element; audio may not be preserved.'
            );
          }
        }

        combinedStream = new MediaStream(tracks);
        const videoBitsPerSecond =
          opts.quality === 'high' ? 8_000_000 : opts.quality === 'medium' ? 4_500_000 : 2_200_000;

        const recorderOptions: MediaRecorderOptions = { videoBitsPerSecond };
        if (opts.mimeType && MediaRecorder.isTypeSupported(opts.mimeType)) {
          recorderOptions.mimeType = opts.mimeType;
        }

        recorder = new MediaRecorder(combinedStream, recorderOptions);
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };

        recorder.onstop = () => {
          opts.signal.removeEventListener('abort', onAbort);
          const actualMime = recorder?.mimeType || opts.mimeType || 'video/webm';
          const outBlob = new Blob(chunks, { type: actualMime });
          chunks.length = 0;
          cleanup();
          if (opts.signal.aborted) {
            reject(new Error('Export cancelled.'));
            return;
          }
          resolve({ blob: outBlob, mimeType: actualMime });
        };

        recorder.onerror = () => {
          opts.signal.removeEventListener('abort', onAbort);
          chunks.length = 0;
          cleanup();
          reject(new Error('MediaRecorder encountered an encoding error.'));
        };

        const scheduleNext = () => {
          if (opts.signal.aborted || video.ended || video.paused) return;
          if (typeof video.requestVideoFrameCallback === 'function') {
            rvfcId = video.requestVideoFrameCallback((_now, meta) => {
              if (opts.signal.aborted) return;
              drawSingleFrame(meta.mediaTime ?? video.currentTime, duration);
              scheduleNext();
            });
          } else {
            rafId = requestAnimationFrame(() => {
              if (opts.signal.aborted) return;
              drawSingleFrame(video.currentTime, duration);
              scheduleNext();
            });
          }
        };

        video.onended = () => {
          drawSingleFrame(duration, duration);
          opts.onFrameProgress(100);
          if (recorder && recorder.state !== 'inactive') {
            recorder.stop();
          }
        };

        video.currentTime = 0;
        recorder.start(250);
        if (audioCtx && audioCtx.state === 'suspended') {
          await audioCtx.resume();
        }
        await video.play();
        scheduleNext();
      } catch (err) {
        opts.signal.removeEventListener('abort', onAbort);
        chunks.length = 0;
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    };
  });
}
