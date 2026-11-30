import React, { useRef, useState } from 'react';
import { Upload, Trash2, RefreshCw, Film, PlayCircle, AlertTriangle } from 'lucide-react';
import { useProjectStore } from '@/stores/useProjectStore';
import { useUIStore } from '@/stores/useUIStore';
import { probeVideoFile } from '@/services/video/videoService';
import { formatFileSize, validateVideoFile } from '@/utils/validation';
import { formatTimecode } from '@/utils/time';
import { t } from '@/utils/i18n';

export const MediaPanel: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  const project = useProjectStore((s) => s.project);
  const videoUrl = useProjectStore((s) => s.videoUrl);
  const videoMissing = useProjectStore((s) => s.videoMissing);
  const setProjectVideo = useProjectStore((s) => s.setProjectVideo);
  const removeProjectVideo = useProjectStore((s) => s.removeProjectVideo);

  const settings = useUIStore((s) => s.settings);
  const addToast = useUIStore((s) => s.addToast);
  const setDuration = useUIStore((s) => s.setDuration);
  const requestSeek = useUIStore((s) => s.requestSeek);
  const lang = settings.language;

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    const validation = validateVideoFile(file, settings.maxVideoUploadMB);
    if (!validation.valid) {
      addToast('error', validation.error || 'Unsupported video file.');
      return;
    }
    if (validation.warning) {
      addToast('warning', validation.warning);
    }

    setBusy(true);
    try {
      const { meta, thumbnailDataUrl } = await probeVideoFile(file);
      await setProjectVideo(file, meta, thumbnailDataUrl);
      setDuration(meta.duration);
      requestSeek(0);
      addToast(
        'success',
        lang === 'bn'
          ? `ভিডিও ইমপোর্ট হয়েছে (${meta.width}×${meta.height})`
          : `Video imported (${meta.width}×${meta.height})`
      );
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to decode video.');
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const loadBundledSampleVideo = async () => {
    setBusy(true);
    try {
      const res = await fetch(import.meta.env.BASE_URL + 'samples/test-video.mp4');
      if (!res.ok) throw new Error('Sample video not found in /samples/test-video.mp4');
      const blob = await res.blob();
      const file = new File([blob], 'test-video.mp4', { type: 'video/mp4' });
      await handleFileSelected(file);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Could not load sample video.');
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0])}
      />

      <button
        type="button"
        disabled={busy}
        onClick={() => fileInputRef.current?.click()}
        className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--studio-border)] bg-[var(--studio-elevated)]/60 p-5 text-center transition hover:border-indigo-500 hover:bg-indigo-500/10 disabled:opacity-50"
      >
        <Upload className="h-6 w-6 text-indigo-400" />
        <div className="text-xs font-semibold text-[var(--studio-text)]">
          {busy
            ? 'Loading...'
            : videoUrl
              ? t(lang, 'replaceVideo')
              : t(lang, 'importVideo')}
        </div>
        <div className="text-[11px] text-[var(--studio-muted)]">{t(lang, 'dropVideoHint')}</div>
      </button>

      {!videoUrl && (
        <button
          type="button"
          disabled={busy}
          onClick={loadBundledSampleVideo}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-3 py-2 text-xs font-medium text-[var(--studio-text)] hover:border-indigo-500/50"
        >
          <PlayCircle className="h-4 w-4 text-emerald-400" />
          {lang === 'bn' ? 'টেস্ট ভিডিও লোড করুন (৫ সেকেন্ড)' : 'Load Bundled Test Video (5s)'}
        </button>
      )}

      {videoMissing && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{t(lang, 'missingVideoWarning')}</span>
        </div>
      )}

      {project.videoMeta && (
        <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-elevated)]/50 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Film className="h-4 w-4 shrink-0 text-indigo-400" />
              <span className="truncate text-xs font-semibold text-[var(--studio-text)]">
                {project.videoMeta.fileName}
              </span>
            </div>
          </div>

          {project.thumbnailDataUrl && (
            <img
              src={project.thumbnailDataUrl}
              alt="Video thumbnail"
              className="mb-2.5 h-28 w-full rounded-lg bg-black object-cover"
            />
          )}

          <dl className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="rounded bg-[var(--studio-panel)] p-1.5">
              <dt className="text-[var(--studio-muted)]">{t(lang, 'resolution')}</dt>
              <dd className="font-mono font-semibold text-[var(--studio-text)]">
                {project.videoMeta.width}×{project.videoMeta.height}
              </dd>
            </div>
            <div className="rounded bg-[var(--studio-panel)] p-1.5">
              <dt className="text-[var(--studio-muted)]">{t(lang, 'duration')}</dt>
              <dd className="font-mono font-semibold text-[var(--studio-text)]">
                {formatTimecode(project.videoMeta.duration)}
              </dd>
            </div>
            <div className="rounded bg-[var(--studio-panel)] p-1.5">
              <dt className="text-[var(--studio-muted)]">Size</dt>
              <dd className="font-mono font-semibold text-[var(--studio-text)]">
                {formatFileSize(project.videoMeta.fileSize)}
              </dd>
            </div>
            <div className="rounded bg-[var(--studio-panel)] p-1.5">
              <dt className="text-[var(--studio-muted)]">Ratio</dt>
              <dd className="font-mono font-semibold text-[var(--studio-text)]">
                {project.videoMeta.aspectRatio.toFixed(2)}:1
              </dd>
            </div>
          </dl>

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel)] px-2.5 py-1.5 text-xs font-medium text-[var(--studio-text)] hover:border-indigo-500"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t(lang, 'replaceVideo')}
            </button>
            <button
              type="button"
              onClick={removeProjectVideo}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20"
              aria-label={t(lang, 'removeVideo')}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
