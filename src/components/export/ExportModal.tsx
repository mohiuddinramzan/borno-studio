import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Download,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Cpu,
  RefreshCw,
} from 'lucide-react';
import type {
  ExportConfig,
  ExportProgress,
  ExportQuality,
  ExportResolution,
  ExportStrategy,
  FFmpegCapabilityReport,
} from '@/types';
import { useProjectStore } from '@/stores/useProjectStore';
import { useFontStore } from '@/stores/useFontStore';
import { useUIStore } from '@/stores/useUIStore';
import { db } from '@/services/database/db';
import {
  detectExportCapabilities,
  probeFFmpegCapabilities,
  startVideoExport,
  type ExportJobHandle,
} from '@/services/export/exportEngine';
import { resolveCanvasDimensions } from '@/services/video/videoService';
import { estimateExportMemoryMB, formatFileSize, isLikelyMobileDevice } from '@/utils/validation';
import { t } from '@/utils/i18n';

export const ExportModal: React.FC = () => {
  const isOpen = useUIStore((s) => s.isExportModalOpen);
  const setOpen = useUIStore((s) => s.setExportModalOpen);
  const lang = useUIStore((s) => s.settings.language);
  const addToast = useUIStore((s) => s.addToast);

  const project = useProjectStore((s) => s.project);
  const videoUrl = useProjectStore((s) => s.videoUrl);
  const fonts = useFontStore((s) => s.fonts);

  const [config, setConfig] = useState<ExportConfig>({
    resolution: '720p',
    fps: 30,
    quality: 'medium',
    includeAudio: true,
    includeSubtitles: true,
    strategy: 'auto',
    allowWebmFallback: false,
  });

  const [progress, setProgress] = useState<ExportProgress>({
    stage: 'idle',
    percent: 0,
    message: '',
    warnings: [],
  });

  const [ffReport, setFfReport] = useState<FFmpegCapabilityReport | null>(null);
  const [probing, setProbing] = useState(false);

  const jobRef = useRef<ExportJobHandle | null>(null);
  const outputUrlRef = useRef<string | null>(null);

  const caps = useMemo(() => detectExportCapabilities(), []);

  useEffect(() => {
    return () => {
      if (outputUrlRef.current) {
        URL.revokeObjectURL(outputUrlRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

  const isRunning =
    progress.stage !== 'idle' &&
    progress.stage !== 'completed' &&
    progress.stage !== 'cancelled' &&
    progress.stage !== 'error';

  const srcW = project.videoMeta?.width || 1280;
  const srcH = project.videoMeta?.height || 720;
  const srcDur = project.videoMeta?.duration || 10;
  const targetH =
    config.resolution === '1080p' ? 1080 : config.resolution === '720p' ? 720 : srcH;
  const targetDims = resolveCanvasDimensions(project.settings.aspectRatio, srcW, srcH, targetH);
  const estMemMB = estimateExportMemoryMB(targetDims.width, targetDims.height, srcDur, config.quality);
  const showMobileMemWarning = isLikelyMobileDevice() && estMemMB > 320;

  const handleProbeFFmpeg = async () => {
    setProbing(true);
    try {
      const report = await probeFFmpegCapabilities();
      setFfReport(report);
    } finally {
      setProbing(false);
    }
  };

  const handleStart = async () => {
    if (outputUrlRef.current) {
      URL.revokeObjectURL(outputUrlRef.current);
      outputUrlRef.current = null;
    }

    let videoBlob: Blob | null = null;
    if (project.videoId) {
      try {
        const rec = await db.videos.get(project.videoId);
        videoBlob = rec?.blob ?? null;
      } catch {
        videoBlob = null;
      }
    }

    const job = startVideoExport({
      project,
      videoUrl,
      videoBlob,
      fonts,
      config,
      onProgress: (p) => {
        if (p.outputUrl) outputUrlRef.current = p.outputUrl;
        setProgress(p);
      },
    });
    jobRef.current = job;

    const finalState = await job.promise;
    jobRef.current = null;
    if (finalState.stage === 'completed') {
      addToast('success', lang === 'bn' ? 'ভিডিও এক্সপোর্ট সম্পন্ন হয়েছে!' : 'Video export completed!');
    }
  };

  const handleCancel = () => {
    jobRef.current?.cancel();
  };

  const handleClose = () => {
    if (isRunning) {
      handleCancel();
    }
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--studio-border)] bg-[var(--studio-panel)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--studio-border)] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-[var(--studio-text)]">{t(lang, 'exportTitle')}</h2>
            <p className="text-[11px] text-[var(--studio-muted)]">{t(lang, 'exportSubtitle')}</p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-[var(--studio-muted)] hover:bg-[var(--studio-elevated)] hover:text-[var(--studio-text)]"
            aria-label={t(lang, 'close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-5 text-xs">
          {!videoUrl && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {lang === 'bn'
                  ? 'এক্সপোর্ট করার আগে অনুগ্রহ করে মিডিয়া প্যানেল থেকে একটি ভিডিও ইমপোর্ট করুন।'
                  : 'Please import a video from the Media panel before exporting.'}
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[var(--studio-muted)]">
                {t(lang, 'resolution')}
              </label>
              <select
                disabled={isRunning}
                value={config.resolution}
                onChange={(e) =>
                  setConfig({ ...config, resolution: e.target.value as ExportResolution })
                }
                className="w-full rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2.5 py-2 text-xs text-[var(--studio-text)]"
              >
                <option value="720p">720p HD</option>
                <option value="1080p">1080p Full HD</option>
                <option value="original">Original ({project.videoMeta?.height || 720}p)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[var(--studio-muted)]">
                {t(lang, 'fps')}
              </label>
              <select
                disabled={isRunning}
                value={config.fps}
                onChange={(e) =>
                  setConfig({ ...config, fps: parseInt(e.target.value, 10) as 24 | 30 | 60 })
                }
                className="w-full rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2.5 py-2 text-xs text-[var(--studio-text)]"
              >
                <option value={24}>24 FPS (Cinema)</option>
                <option value={30}>30 FPS (Standard)</option>
                <option value={60}>60 FPS (Smooth)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[var(--studio-muted)]">
                {t(lang, 'quality')}
              </label>
              <select
                disabled={isRunning}
                value={config.quality}
                onChange={(e) => setConfig({ ...config, quality: e.target.value as ExportQuality })}
                className="w-full rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2.5 py-2 text-xs text-[var(--studio-text)]"
              >
                <option value="high">High (CRF 18)</option>
                <option value="medium">Balanced (CRF 23)</option>
                <option value="fast">Fast / Mobile (CRF 28)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[var(--studio-muted)]">
                {t(lang, 'exportEngine')}
              </label>
              <select
                disabled={isRunning}
                value={config.strategy}
                onChange={(e) =>
                  setConfig({ ...config, strategy: e.target.value as ExportStrategy })
                }
                className="w-full rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2.5 py-2 text-xs text-[var(--studio-text)]"
              >
                <option value="auto">Auto (Canvas2D + FFmpeg.wasm MP4)</option>
                <option value="canvas-native">Native MP4 Recorder (No Transcode)</option>
                <option value="ffmpeg-libass">FFmpeg.wasm libass (Requires libass)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap gap-4">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  disabled={isRunning}
                  checked={config.includeAudio}
                  onChange={(e) => setConfig({ ...config, includeAudio: e.target.checked })}
                  className="h-4 w-4 accent-indigo-500"
                />
                <span>{t(lang, 'includeAudio')}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  disabled={isRunning}
                  checked={config.includeSubtitles}
                  onChange={(e) => setConfig({ ...config, includeSubtitles: e.target.checked })}
                  className="h-4 w-4 accent-indigo-500"
                />
                <span>{t(lang, 'includeSubtitles')}</span>
              </label>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[var(--studio-muted)]">
              <input
                type="checkbox"
                disabled={isRunning}
                checked={Boolean(config.allowWebmFallback)}
                onChange={(e) => setConfig({ ...config, allowWebmFallback: e.target.checked })}
                className="h-3.5 w-3.5 accent-indigo-500"
              />
              <span>
                {lang === 'bn'
                  ? 'MP4 অসম্ভব হলে WebM ফরম্যাটে এক্সপোর্ট করার অনুমতি দিন (ডিফল্ট: বন্ধ)'
                  : 'Allow WebM fallback if MP4 (H.264/AAC) encoding is unavailable (default: off)'}
              </span>
            </label>
          </div>

          {showMobileMemWarning && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Estimated RAM: ~{estMemMB} MB ({targetDims.width}×{targetDims.height}). On Android
                browsers, 720p + Fast quality is recommended for stability.
              </span>
            </div>
          )}

          {/* Browser & Real FFmpeg.wasm Capability Check */}
          <div className="space-y-1.5 rounded-lg bg-[var(--studio-elevated)]/60 p-2.5 text-[10px] text-[var(--studio-muted)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 text-indigo-400" />
                <span>
                  Output: {targetDims.width}×{targetDims.height} (~{estMemMB} MB est.)
                </span>
                <span>·</span>
                <span>Native MP4: {caps.supportsNativeMp4Recording ? 'Yes' : 'No (uses FFmpeg)'}</span>
              </div>
              <button
                type="button"
                disabled={probing || isRunning}
                onClick={handleProbeFFmpeg}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-[var(--studio-border)] bg-[var(--studio-panel)] px-2 py-0.5 text-[10px] font-semibold text-[var(--studio-text)] hover:border-indigo-500 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${probing ? 'animate-spin' : ''}`} />
                Check FFmpeg
              </button>
            </div>

            {ffReport && (
              <div className="border-t border-[var(--studio-border)] pt-1.5 text-[10px]">
                {ffReport.available ? (
                  <span className="text-emerald-400">
                    FFmpeg.wasm ready ({ffReport.source}) · libx264:{' '}
                    {ffReport.hasH264 ? 'Yes' : 'No'} · AAC: {ffReport.hasAac ? 'Yes' : 'No'} ·
                    libass: {ffReport.hasAss ? 'Yes' : 'No'}
                  </span>
                ) : (
                  <span className="text-amber-300">
                    FFmpeg.wasm unavailable: {ffReport.error}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Progress & Status */}
          {progress.stage !== 'idle' && (
            <div className="space-y-2 rounded-xl border border-[var(--studio-border)] bg-[var(--studio-elevated)]/50 p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-[var(--studio-text)]">
                  {isRunning && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-indigo-400" />}
                  {progress.stage === 'completed' && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  )}
                  {(progress.stage === 'error' || progress.stage === 'cancelled') && (
                    <XCircle className="h-4 w-4 shrink-0 text-red-400" />
                  )}
                  <span>{progress.message}</span>
                </span>
                <span className="shrink-0 font-mono font-bold text-indigo-400">
                  {progress.percent}%
                </span>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--studio-panel)]">
                <div
                  className={`h-full transition-all duration-200 ${
                    progress.stage === 'error'
                      ? 'bg-red-500'
                      : progress.stage === 'completed'
                        ? 'bg-emerald-500'
                        : 'bg-indigo-500'
                  }`}
                  style={{ width: `${progress.percent}%` }}
                />
              </div>

              {progress.engineUsed && (
                <div className="text-[10px] text-[var(--studio-muted)]">
                  Engine: {progress.engineUsed}
                </div>
              )}

              {progress.warnings.length > 0 && (
                <div className="space-y-1 rounded-lg bg-amber-500/10 p-2 text-[11px] text-amber-300">
                  {progress.warnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}

              {progress.stage === 'completed' && progress.outputUrl && (
                <a
                  href={progress.outputUrl}
                  download={progress.outputFileName || 'borno-studio-export.mp4'}
                  className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                >
                  <Download className="h-4 w-4" />
                  {t(lang, 'downloadVideo')} ({formatFileSize(progress.outputSize || 0)})
                </a>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[var(--studio-border)] px-5 py-3">
          {isRunning ? (
            <button
              type="button"
              onClick={handleCancel}
              className="rounded-lg border border-red-500/40 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/25"
            >
              {t(lang, 'cancelExport')}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-lg border border-[var(--studio-border)] px-4 py-2 text-xs font-medium text-[var(--studio-text)] hover:bg-[var(--studio-elevated)]"
              >
                {t(lang, 'close')}
              </button>
              <button
                type="button"
                disabled={!videoUrl}
                onClick={handleStart}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                {t(lang, 'startExport')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
