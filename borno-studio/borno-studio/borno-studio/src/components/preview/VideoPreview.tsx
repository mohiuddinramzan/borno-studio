import React, { useCallback, useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Maximize,
  ZoomIn,
  ZoomOut,
  AlertCircle,
  Film,
} from 'lucide-react';
import type { AspectRatioOption } from '@/types';
import { useProjectStore } from '@/stores/useProjectStore';
import { useUIStore } from '@/stores/useUIStore';
import { useFontStore } from '@/stores/useFontStore';
import { renderSubtitlesOnCanvas } from '@/services/rendering/subtitleRenderer';
import { resolveCanvasDimensions } from '@/services/video/videoService';
import { formatTimecode } from '@/utils/time';
import { t } from '@/utils/i18n';

const ASPECT_OPTIONS: { value: AspectRatioOption; label: string }[] = [
  { value: 'original', label: 'Original' },
  { value: '9:16', label: '9:16' },
  { value: '16:9', label: '16:9' },
  { value: '1:1', label: '1:1' },
  { value: '4:5', label: '4:5' },
];

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export const VideoPreview: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const lastUiSyncRef = useRef<number>(0);

  const project = useProjectStore((s) => s.project);
  const videoUrl = useProjectStore((s) => s.videoUrl);
  const videoMissing = useProjectStore((s) => s.videoMissing);
  const updateProjectSettings = useProjectStore((s) => s.updateProjectSettings);

  const lang = useUIStore((s) => s.settings.language);
  const currentTime = useUIStore((s) => s.currentTime);
  const duration = useUIStore((s) => s.duration);
  const isPlaying = useUIStore((s) => s.isPlaying);
  const playbackRate = useUIStore((s) => s.playbackRate);
  const isMuted = useUIStore((s) => s.isMuted);
  const previewZoom = useUIStore((s) => s.previewZoom);
  const seekRequest = useUIStore((s) => s.seekRequest);

  const setCurrentTime = useUIStore((s) => s.setCurrentTime);
  const setDuration = useUIStore((s) => s.setDuration);
  const setIsPlaying = useUIStore((s) => s.setIsPlaying);
  const togglePlay = useUIStore((s) => s.togglePlay);
  const setPlaybackRate = useUIStore((s) => s.setPlaybackRate);
  const setIsMuted = useUIStore((s) => s.setIsMuted);
  const setPreviewZoom = useUIStore((s) => s.setPreviewZoom);
  const requestSeek = useUIStore((s) => s.requestSeek);
  const setActiveSidebarTab = useUIStore((s) => s.setActiveSidebarTab);
  const setMobileSheet = useUIStore((s) => s.setMobileSheet);

  const loadedFontIds = useFontStore((s) => s.loadedFontIds);

  const dims = resolveCanvasDimensions(
    project.settings.aspectRatio,
    project.videoMeta?.width || 1280,
    project.videoMeta?.height || 720,
    720
  );

  const drawFrameAt = useCallback(
    (timeSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (canvas.width !== dims.width || canvas.height !== dims.height) {
        canvas.width = dims.width;
        canvas.height = dims.height;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#090b10';
      ctx.fillRect(0, 0, dims.width, dims.height);

      const video = videoRef.current;
      if (video && videoUrl && video.readyState >= 2) {
        const vW = video.videoWidth || dims.width;
        const vH = video.videoHeight || dims.height;
        const scale = Math.min(dims.width / vW, dims.height / vH);
        const drawW = vW * scale;
        const drawH = vH * scale;
        const dx = (dims.width - drawW) / 2;
        const dy = (dims.height - drawH) / 2;
        ctx.drawImage(video, dx, dy, drawW, drawH);
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.04)';
        ctx.lineWidth = 1;
        for (let x = 0; x < dims.width; x += 64) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, dims.height);
          ctx.stroke();
        }
        for (let y = 0; y < dims.height; y += 64) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(dims.width, y);
          ctx.stroke();
        }
      }

      const proj = useProjectStore.getState().project;
      renderSubtitlesOnCanvas(ctx, dims.width, dims.height, proj.subtitles, proj.tracks, timeSec);
    },
    [dims.width, dims.height, videoUrl]
  );

  // Sync video duration when metadata loads or project has no video
  useEffect(() => {
    if (project.videoMeta?.duration) {
      setDuration(project.videoMeta.duration);
    } else {
      const maxSubEnd = project.subtitles.reduce((m, s) => Math.max(m, s.endTime), 15);
      setDuration(Math.max(15, Math.ceil(maxSubEnd + 2)));
    }
  }, [project.videoMeta?.duration, project.subtitles, setDuration]);

  // Continuous playback loop (decoupled from React currentTime state to avoid 60fps effect restarts)
  useEffect(() => {
    const video = videoRef.current;
    let rafId = 0;

    if (video && videoUrl) {
      video.playbackRate = playbackRate;
      video.muted = isMuted;
      if (!isPlaying) {
        video.pause();
        return;
      }

      video.play().catch(() => setIsPlaying(false));
      const loop = (now: number) => {
        if (video.paused || video.ended) return;
        drawFrameAt(video.currentTime);
        // Throttle store currentTime sync to ~20fps so timeline playhead moves smoothly without 60fps React re-render churn
        if (now - lastUiSyncRef.current >= 50) {
          lastUiSyncRef.current = now;
          setCurrentTime(video.currentTime);
        }
        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
      return () => {
        if (rafId) cancelAnimationFrame(rafId);
      };
    }

    // Virtual playback timer when previewing subtitles without an imported video
    if (!isPlaying) return;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = ((now - lastTs) / 1000) * useUIStore.getState().playbackRate;
      lastTs = now;
      const cur = useUIStore.getState().currentTime;
      const dur = useUIStore.getState().duration;
      const next = cur + dt;
      if (next >= dur) {
        drawFrameAt(0);
        setCurrentTime(0);
        setIsPlaying(false);
        return;
      }
      drawFrameAt(next);
      setCurrentTime(next);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, playbackRate, isMuted, videoUrl, drawFrameAt, setCurrentTime, setIsPlaying]);

  // Handle explicit seek requests from timeline or keyboard arrows
  useEffect(() => {
    if (!seekRequest) return;
    const video = videoRef.current;
    if (video && videoUrl && Number.isFinite(seekRequest.time)) {
      video.currentTime = seekRequest.time;
    } else {
      drawFrameAt(seekRequest.time);
    }
  }, [seekRequest, videoUrl, drawFrameAt]);

  // Immediate redraw whenever paused and subtitles, tracks, fonts, aspect ratio, or seek time change
  useEffect(() => {
    if (!isPlaying) {
      drawFrameAt(currentTime);
    }
  }, [isPlaying, currentTime, project.subtitles, project.tracks, loadedFontIds, drawFrameAt]);

  const stepFrame = (deltaFrames: number) => {
    const fps = project.settings.fps || 30;
    const next = Math.max(0, Math.min(duration, currentTime + deltaFrames / fps));
    requestSeek(next);
  };

  const handleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    } else {
      el.requestFullscreen?.().catch(() => undefined);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[var(--studio-bg)]">
      {/* Top Preview Bar: Aspect Ratio + Zoom */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--studio-border)] bg-[var(--studio-panel)]/70 px-3 py-1.5 text-xs">
        <div className="flex items-center gap-1">
          <span className="mr-1 hidden text-[var(--studio-muted)] sm:inline">
            {t(lang, 'aspectRatio')}:
          </span>
          {ASPECT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => updateProjectSettings({ aspectRatio: opt.value })}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                project.settings.aspectRatio === opt.value
                  ? 'bg-indigo-600 text-white'
                  : 'text-[var(--studio-muted)] hover:bg-[var(--studio-elevated)] hover:text-[var(--studio-text)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPreviewZoom(previewZoom - 0.15)}
            className="rounded p-1 text-[var(--studio-muted)] hover:bg-[var(--studio-elevated)] hover:text-[var(--studio-text)]"
            aria-label={t(lang, 'zoomOut')}
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-10 text-center font-mono text-[11px] text-[var(--studio-muted)]">
            {Math.round(previewZoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setPreviewZoom(previewZoom + 0.15)}
            className="rounded p-1 text-[var(--studio-muted)] hover:bg-[var(--studio-elevated)] hover:text-[var(--studio-text)]"
            aria-label={t(lang, 'zoomIn')}
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFullscreen}
            className="ml-1 rounded p-1 text-[var(--studio-muted)] hover:bg-[var(--studio-elevated)] hover:text-[var(--studio-text)]"
            aria-label="Fullscreen"
          >
            <Maximize className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Video Missing Warning Banner */}
      {videoMissing && (
        <div className="flex items-center justify-between gap-2 bg-amber-500/15 px-3 py-1.5 text-xs text-amber-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{t(lang, 'missingVideoWarning')}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveSidebarTab('media');
              setMobileSheet('media');
            }}
            className="shrink-0 rounded-md bg-amber-500/25 px-2 py-0.5 font-semibold text-amber-200 hover:bg-amber-500/35"
          >
            {t(lang, 'importVideo')}
          </button>
        </div>
      )}

      {/* Center Canvas Stage */}
      <div
        ref={stageRef}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3"
      >
        <video
          ref={videoRef}
          src={videoUrl || undefined}
          playsInline
          preload="auto"
          className="hidden"
          onLoadedData={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration) && v.duration > 0) {
              setDuration(v.duration);
            }
            drawFrameAt(v.currentTime);
          }}
          onSeeked={(e) => drawFrameAt(e.currentTarget.currentTime)}
          onEnded={() => {
            setIsPlaying(false);
            if (videoRef.current) setCurrentTime(videoRef.current.duration || duration);
          }}
        />

        <div
          className="relative flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-xl border border-[var(--studio-border)] bg-black shadow-2xl"
          style={{
            transform: `scale(${previewZoom})`,
            transformOrigin: 'center center',
            aspectRatio: `${dims.width} / ${dims.height}`,
            maxHeight: '100%',
            maxWidth: '100%',
          }}
        >
          <canvas
            ref={canvasRef}
            className="h-full w-full object-contain"
            onClick={togglePlay}
          />
          {!videoUrl && project.subtitles.length === 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveSidebarTab('media');
                setMobileSheet('media');
              }}
              className="absolute flex flex-col items-center gap-2 rounded-xl border border-dashed border-white/20 bg-black/50 px-5 py-4 text-center text-xs text-slate-300 backdrop-blur-sm transition hover:border-indigo-400 hover:text-white"
            >
              <Film className="h-6 w-6 text-indigo-400" />
              <span className="font-semibold">{t(lang, 'importVideo')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Bottom Playback Transport Controls */}
      <div className="flex flex-col gap-1.5 border-t border-[var(--studio-border)] bg-[var(--studio-panel)] px-3 py-2">
        <input
          type="range"
          min={0}
          max={duration}
          step={0.02}
          value={Math.min(currentTime, duration)}
          onChange={(e) => requestSeek(parseFloat(e.target.value))}
          aria-label="Seek video"
          className="h-1.5 w-full cursor-pointer accent-indigo-500"
        />

        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="font-mono text-[11px] text-[var(--studio-muted)]">
            <span className="font-semibold text-[var(--studio-text)]">
              {formatTimecode(currentTime)}
            </span>{' '}
            / {formatTimecode(duration)}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stepFrame(-1)}
              title="Previous Frame"
              className="rounded-lg p-1.5 text-[var(--studio-text)] hover:bg-[var(--studio-elevated)]"
            >
              <SkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-white shadow hover:bg-indigo-500"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => stepFrame(1)}
              title="Next Frame"
              className="rounded-lg p-1.5 text-[var(--studio-text)] hover:bg-[var(--studio-elevated)]"
            >
              <SkipForward className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={playbackRate}
              onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
              aria-label={t(lang, 'playbackSpeed')}
              className="rounded-md border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-1.5 py-0.5 text-[11px] text-[var(--studio-text)]"
            >
              {SPEED_OPTIONS.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}x
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setIsMuted(!isMuted)}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              className="rounded-lg p-1.5 text-[var(--studio-text)] hover:bg-[var(--studio-elevated)]"
            >
              {isMuted ? <VolumeX className="h-4 w-4 text-red-400" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
