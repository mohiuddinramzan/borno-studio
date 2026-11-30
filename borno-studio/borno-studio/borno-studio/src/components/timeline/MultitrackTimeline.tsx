import React, { useRef, useState } from 'react';
import {
  Plus,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Trash2,
  Magnet,
  ZoomIn,
  ZoomOut,
  Film,
  Type,
} from 'lucide-react';
import { useProjectStore } from '@/stores/useProjectStore';
import { useUIStore } from '@/stores/useUIStore';
import { formatShortTime, MIN_SUBTITLE_DURATION, roundTime } from '@/utils/time';
import { t } from '@/utils/i18n';

interface DragState {
  mode: 'move' | 'resize-left' | 'resize-right';
  subtitleId: string;
  startX: number;
  origStart: number;
  origEnd: number;
  previewStart: number;
  previewEnd: number;
}

export const MultitrackTimeline: React.FC = () => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const latestDragRef = useRef<DragState | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  const project = useProjectStore((s) => s.project);
  const selectedIds = useProjectStore((s) => s.selectedSubtitleIds);
  const selectSubtitle = useProjectStore((s) => s.selectSubtitle);
  const addSubtitle = useProjectStore((s) => s.addSubtitle);
  const addTrack = useProjectStore((s) => s.addTrack);
  const renameTrack = useProjectStore((s) => s.renameTrack);
  const toggleTrackVisibility = useProjectStore((s) => s.toggleTrackVisibility);
  const toggleTrackLock = useProjectStore((s) => s.toggleTrackLock);
  const deleteTrack = useProjectStore((s) => s.deleteTrack);
  const updateSubtitleTiming = useProjectStore((s) => s.updateSubtitleTiming);
  const moveSubtitles = useProjectStore((s) => s.moveSubtitles);

  const settings = useUIStore((s) => s.settings);
  const updateSettings = useUIStore((s) => s.updateSettings);
  const currentTime = useUIStore((s) => s.currentTime);
  const duration = useUIStore((s) => s.duration);
  const timelineZoom = useUIStore((s) => s.timelineZoom);
  const setTimelineZoom = useUIStore((s) => s.setTimelineZoom);
  const requestSeek = useUIStore((s) => s.requestSeek);

  const lang = settings.language;
  const pxPerSec = timelineZoom;
  const totalWidth = Math.max(600, Math.ceil((duration + 4) * pxPerSec));

  const snapTime = (candidate: number, ignoreId: string): number => {
    if (!settings.snapEnabled) return roundTime(candidate);
    const thresholdSec = 8 / pxPerSec;
    const snapPoints: number[] = [0, useUIStore.getState().currentTime, duration];
    for (const s of useProjectStore.getState().project.subtitles) {
      if (s.id === ignoreId) continue;
      snapPoints.push(s.startTime, s.endTime);
    }
    let best = candidate;
    let bestDist = thresholdSec;
    for (const pt of snapPoints) {
      const d = Math.abs(pt - candidate);
      if (d < bestDist) {
        bestDist = d;
        best = pt;
      }
    }
    return roundTime(best);
  };

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const updateFromX = (clientX: number) => {
      const x = Math.max(0, clientX - rect.left);
      requestSeek(Math.min(duration, x / pxPerSec));
    };
    updateFromX(e.clientX);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events in tests
    }

    const onMove = (ev: PointerEvent) => updateFromX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startClipDrag = (
    e: React.PointerEvent,
    mode: DragState['mode'],
    subId: string,
    origStart: number,
    origEnd: number,
    isLocked: boolean
  ) => {
    e.stopPropagation();
    const multi = e.ctrlKey || e.metaKey || e.shiftKey;
    if (!selectedIds.includes(subId) || multi) {
      selectSubtitle(subId, multi);
    }
    if (isLocked) return;

    const initial: DragState = {
      mode,
      subtitleId: subId,
      startX: e.clientX,
      origStart,
      origEnd,
      previewStart: origStart,
      previewEnd: origEnd,
    };
    latestDragRef.current = initial;
    setDrag(initial);

    const onMove = (ev: PointerEvent) => {
      const deltaSec = (ev.clientX - initial.startX) / pxPerSec;
      const clipDur = initial.origEnd - initial.origStart;

      let nextStart = initial.origStart;
      let nextEnd = initial.origEnd;

      if (mode === 'move') {
        nextStart = Math.max(0, snapTime(initial.origStart + deltaSec, subId));
        nextEnd = roundTime(nextStart + clipDur);
      } else if (mode === 'resize-left') {
        nextStart = Math.max(
          0,
          Math.min(
            initial.origEnd - MIN_SUBTITLE_DURATION,
            snapTime(initial.origStart + deltaSec, subId)
          )
        );
      } else if (mode === 'resize-right') {
        nextEnd = Math.max(
          initial.origStart + MIN_SUBTITLE_DURATION,
          snapTime(initial.origEnd + deltaSec, subId)
        );
      }

      const updated: DragState = {
        ...initial,
        previewStart: nextStart,
        previewEnd: nextEnd,
      };
      latestDragRef.current = updated;
      setDrag(updated);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);

      // Read committed drag state from ref OUTSIDE React setState updater to prevent
      // React 18 StrictMode double-commits and duplicate Undo history entries.
      const finalState = latestDragRef.current;
      latestDragRef.current = null;
      setDrag(null);

      if (!finalState) return;
      if (finalState.mode === 'move') {
        const delta = finalState.previewStart - finalState.origStart;
        if (Math.abs(delta) > 0.005) {
          const currentSelected = useProjectStore.getState().selectedSubtitleIds;
          const idsToMove = currentSelected.includes(finalState.subtitleId)
            ? currentSelected
            : [finalState.subtitleId];
          moveSubtitles(idsToMove, delta, undefined, duration + 2);
        }
      } else {
        if (
          Math.abs(finalState.previewStart - finalState.origStart) > 0.005 ||
          Math.abs(finalState.previewEnd - finalState.origEnd) > 0.005
        ) {
          updateSubtitleTiming(
            finalState.subtitleId,
            finalState.previewStart,
            finalState.previewEnd,
            duration + 2
          );
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const tickStep = pxPerSec >= 140 ? 0.5 : pxPerSec >= 60 ? 1 : pxPerSec >= 35 ? 2 : 5;
  const ticks: number[] = [];
  for (let sec = 0; sec <= duration + 2; sec = roundTime(sec + tickStep)) {
    ticks.push(sec);
  }

  return (
    <section className="no-select flex h-44 shrink-0 flex-col border-t border-[var(--studio-border)] bg-[var(--studio-panel)] sm:h-52 md:h-56">
      {/* Timeline Toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--studio-border)] px-3 py-1.5 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              addSubtitle({
                startTime: currentTime,
                endTime: Math.min(duration, currentTime + 2.5),
              })
            }
            className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" />
            {t(lang, 'addSubtitle')}
          </button>

          <button
            type="button"
            onClick={() => addTrack()}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--studio-text)] hover:border-indigo-500"
          >
            <Plus className="h-3 w-3" />
            {t(lang, 'addTrack')}
          </button>

          <button
            type="button"
            onClick={() => updateSettings({ snapEnabled: !settings.snapEnabled })}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium ${
              settings.snapEnabled
                ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
                : 'border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-muted)]'
            }`}
          >
            <Magnet className="h-3 w-3" />
            <span className="hidden sm:inline">{t(lang, 'snap')}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTimelineZoom(timelineZoom - 20)}
            className="rounded p-1 text-[var(--studio-muted)] hover:bg-[var(--studio-elevated)] hover:text-[var(--studio-text)]"
            aria-label={t(lang, 'zoomOut')}
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <input
            type="range"
            min={20}
            max={260}
            value={timelineZoom}
            onChange={(e) => setTimelineZoom(parseInt(e.target.value, 10))}
            aria-label="Timeline zoom"
            className="w-20 sm:w-28"
          />
          <button
            type="button"
            onClick={() => setTimelineZoom(timelineZoom + 20)}
            className="rounded p-1 text-[var(--studio-muted)] hover:bg-[var(--studio-elevated)] hover:text-[var(--studio-text)]"
            aria-label={t(lang, 'zoomIn')}
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Multitrack Area */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Track Headers */}
        <div className="flex w-32 shrink-0 flex-col border-r border-[var(--studio-border)] bg-[var(--studio-panel)] sm:w-40">
          <div className="flex h-7 items-center border-b border-[var(--studio-border)] px-2 font-mono text-[10px] text-[var(--studio-muted)]">
            {formatShortTime(currentTime)}
          </div>

          <div className="flex-1 overflow-y-auto">
            <div className="flex h-10 items-center gap-1.5 border-b border-[var(--studio-border)] px-2 text-[11px] font-semibold text-emerald-400">
              <Film className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t(lang, 'videoTrack')}</span>
            </div>

            {project.tracks.map((track) => (
              <div
                key={track.id}
                className="flex h-11 items-center justify-between gap-1 border-b border-[var(--studio-border)] px-2 text-[11px]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-1">
                  <Type className="h-3 w-3 shrink-0 text-indigo-400" />
                  <input
                    type="text"
                    defaultValue={track.name}
                    onBlur={(e) => renameTrack(track.id, e.target.value)}
                    aria-label="Track name"
                    className="min-w-0 flex-1 truncate bg-transparent text-[11px] font-medium text-[var(--studio-text)] outline-none focus:underline"
                  />
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => toggleTrackVisibility(track.id)}
                    className="rounded p-0.5 text-[var(--studio-muted)] hover:text-[var(--studio-text)]"
                    aria-label="Toggle visibility"
                  >
                    {track.visible ? (
                      <Eye className="h-3 w-3" />
                    ) : (
                      <EyeOff className="h-3 w-3 text-amber-400" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleTrackLock(track.id)}
                    className="rounded p-0.5 text-[var(--studio-muted)] hover:text-[var(--studio-text)]"
                    aria-label="Toggle lock"
                  >
                    {track.locked ? (
                      <Lock className="h-3 w-3 text-red-400" />
                    ) : (
                      <Unlock className="h-3 w-3" />
                    )}
                  </button>
                  {project.tracks.length > 1 && (
                    <button
                      type="button"
                      onClick={() => deleteTrack(track.id)}
                      className="rounded p-0.5 text-red-400/70 hover:text-red-400"
                      aria-label="Delete track"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Scrollable Timeline Canvas */}
        <div ref={scrollRef} className="relative flex-1 overflow-auto bg-[var(--studio-bg)]">
          <div style={{ width: `${totalWidth}px` }} className="relative min-h-full">
            {/* Time Ruler */}
            <div
              onPointerDown={handleRulerPointerDown}
              className="touch-none sticky top-0 z-20 h-7 cursor-ew-resize border-b border-[var(--studio-border)] bg-[var(--studio-panel)]"
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  style={{ left: `${sec * pxPerSec}px` }}
                  className="pointer-events-none absolute top-0 flex h-full flex-col justify-between border-l border-[var(--studio-border)] pl-1"
                >
                  <span className="font-mono text-[9px] text-[var(--studio-muted)]">
                    {formatShortTime(sec)}
                  </span>
                </div>
              ))}
            </div>

            {/* Video Track Lane */}
            <div className="relative h-10 border-b border-[var(--studio-border)] bg-[var(--studio-elevated)]/20">
              {project.videoMeta && (
                <div
                  style={{ width: `${project.videoMeta.duration * pxPerSec}px` }}
                  className="absolute bottom-1 left-0 top-1 flex items-center overflow-hidden rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 text-[11px] font-medium text-emerald-300"
                >
                  <span className="truncate">{project.videoMeta.fileName}</span>
                </div>
              )}
            </div>

            {/* Subtitle Track Lanes */}
            {project.tracks.map((track) => {
              const trackSubs = project.subtitles.filter((s) => s.trackId === track.id);
              return (
                <div
                  key={track.id}
                  className={`relative h-11 border-b border-[var(--studio-border)] ${
                    track.locked ? 'bg-red-500/5' : ''
                  } ${!track.visible ? 'opacity-40' : ''}`}
                >
                  {trackSubs.map((sub) => {
                    const isDraggingThis = drag && drag.subtitleId === sub.id;
                    const displayStart = isDraggingThis ? drag.previewStart : sub.startTime;
                    const displayEnd = isDraggingThis ? drag.previewEnd : sub.endTime;
                    const leftPx = displayStart * pxPerSec;
                    const widthPx = Math.max(18, (displayEnd - displayStart) * pxPerSec);
                    const isSelected = selectedIds.includes(sub.id);

                    return (
                      <div
                        key={sub.id}
                        data-testid={`timeline-clip-${sub.id}`}
                        onPointerDown={(e) =>
                          startClipDrag(e, 'move', sub.id, sub.startTime, sub.endTime, track.locked)
                        }
                        style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                        className={`touch-none group absolute bottom-1 top-1 flex cursor-grab items-center overflow-hidden rounded-md border px-2 text-xs transition-colors active:cursor-grabbing ${
                          isSelected
                            ? 'z-10 border-indigo-400 bg-indigo-600/85 text-white shadow-md'
                            : 'border-indigo-500/40 bg-indigo-500/30 text-[var(--studio-text)] hover:bg-indigo-500/45'
                        }`}
                      >
                        <div
                          onPointerDown={(e) =>
                            startClipDrag(
                              e,
                              'resize-left',
                              sub.id,
                              sub.startTime,
                              sub.endTime,
                              track.locked
                            )
                          }
                          className="touch-none absolute bottom-0 left-0 top-0 w-2.5 cursor-ew-resize hover:bg-white/30"
                        />

                        <span className="truncate text-[11px] font-medium">{sub.text}</span>
                        <span className="ml-auto hidden pl-1 font-mono text-[9px] opacity-75 sm:inline">
                          {(displayEnd - displayStart).toFixed(1)}s
                        </span>

                        <div
                          onPointerDown={(e) =>
                            startClipDrag(
                              e,
                              'resize-right',
                              sub.id,
                              sub.startTime,
                              sub.endTime,
                              track.locked
                            )
                          }
                          className="touch-none absolute bottom-0 right-0 top-0 w-2.5 cursor-ew-resize hover:bg-white/30"
                        />
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {/* Playhead Indicator Line */}
            <div
              style={{ left: `${currentTime * pxPerSec}px` }}
              className="pointer-events-none absolute bottom-0 top-0 z-30 w-0.5 bg-rose-500"
            >
              <div className="-ml-1.5 h-3 w-3 rounded-b-sm bg-rose-500" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
