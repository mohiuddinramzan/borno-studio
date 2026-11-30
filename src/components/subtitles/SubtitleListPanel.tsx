import React from 'react';
import {
  Plus,
  Copy,
  Scissors,
  Merge,
  Trash2,
  ClipboardPaste,
  FileDown,
} from 'lucide-react';
import { useProjectStore } from '@/stores/useProjectStore';
import { useUIStore } from '@/stores/useUIStore';
import { generateAssContent, generateSrtContent } from '@/services/export/assGenerator';
import { triggerBlobDownload } from '@/features/project/projectBackup';
import { formatShortTime } from '@/utils/time';
import { t } from '@/utils/i18n';

export const SubtitleListPanel: React.FC = () => {
  const project = useProjectStore((s) => s.project);
  const selectedIds = useProjectStore((s) => s.selectedSubtitleIds);
  const clipboardCount = useProjectStore((s) => s.clipboardSubtitles.length);
  const selectSubtitle = useProjectStore((s) => s.selectSubtitle);
  const addSubtitle = useProjectStore((s) => s.addSubtitle);
  const updateSubtitleText = useProjectStore((s) => s.updateSubtitleText);
  const updateSubtitleTiming = useProjectStore((s) => s.updateSubtitleTiming);
  const duplicateSubtitles = useProjectStore((s) => s.duplicateSubtitles);
  const splitSubtitle = useProjectStore((s) => s.splitSubtitle);
  const mergeSubtitles = useProjectStore((s) => s.mergeSubtitles);
  const deleteSubtitles = useProjectStore((s) => s.deleteSubtitles);
  const copySelectedSubtitles = useProjectStore((s) => s.copySelectedSubtitles);
  const pasteSubtitles = useProjectStore((s) => s.pasteSubtitles);

  const currentTime = useUIStore((s) => s.currentTime);
  const duration = useUIStore((s) => s.duration);
  const requestSeek = useUIStore((s) => s.requestSeek);
  const lang = useUIStore((s) => s.settings.language);

  const handleAdd = () => {
    const start = Math.min(currentTime, Math.max(0, duration - 1));
    const end = Math.min(duration, start + 2.5);
    addSubtitle({
      startTime: start,
      endTime: end,
      text: lang === 'bn' ? 'নতুন বাংলা সাবটাইটেল' : 'নতুন সাবটাইটেল লিখুন',
    });
  };

  const handleDownloadSrt = () => {
    const srt = generateSrtContent(project.subtitles, project.tracks);
    triggerBlobDownload(new Blob([srt], { type: 'text/plain;charset=utf-8' }), `${project.name}.srt`);
  };

  const handleDownloadAss = () => {
    const ass = generateAssContent(project.subtitles, project.tracks);
    triggerBlobDownload(new Blob([ass], { type: 'text/plain;charset=utf-8' }), `${project.name}.ass`);
  };

  return (
    <div className="flex h-full flex-col">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--studio-border)] p-2.5">
        <button
          type="button"
          onClick={handleAdd}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          <Plus className="h-3.5 w-3.5" />
          {t(lang, 'addSubtitle')}
        </button>

        {clipboardCount > 0 && (
          <button
            type="button"
            onClick={() => pasteSubtitles(currentTime)}
            title={t(lang, 'paste')}
            className="rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] p-1.5 text-[var(--studio-text)] hover:border-indigo-500"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Subtitle Items List */}
      <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
        {project.subtitles.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--studio-border)] p-6 text-center text-xs text-[var(--studio-muted)]">
            {t(lang, 'noSubtitles')}
          </div>
        ) : (
          project.subtitles.map((sub, idx) => {
            const isSelected = selectedIds.includes(sub.id);
            const nextSub = project.subtitles[idx + 1];

            return (
              <div
                key={sub.id}
                onClick={(e) => {
                  selectSubtitle(sub.id, e.ctrlKey || e.metaKey || e.shiftKey);
                  requestSeek(sub.startTime);
                }}
                className={`cursor-pointer rounded-xl border p-2.5 transition ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-500/10'
                    : 'border-[var(--studio-border)] bg-[var(--studio-elevated)]/40 hover:border-[var(--studio-muted)]/50'
                }`}
              >
                {/* Header: Index + Start/End inputs */}
                <div className="mb-1.5 flex items-center justify-between gap-1 text-[11px]">
                  <span className="font-mono font-bold text-indigo-400">#{idx + 1}</span>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="number"
                      step={0.1}
                      min={0}
                      max={Math.max(0, sub.endTime - 0.1)}
                      value={Number(sub.startTime.toFixed(2))}
                      onChange={(e) =>
                        updateSubtitleTiming(
                          sub.id,
                          parseFloat(e.target.value) || 0,
                          sub.endTime,
                          duration
                        )
                      }
                      aria-label={t(lang, 'startTime')}
                      className="w-14 rounded border border-[var(--studio-border)] bg-[var(--studio-panel)] px-1 py-0.5 text-center font-mono text-[11px] text-[var(--studio-text)]"
                    />
                    <span className="text-[var(--studio-muted)]">→</span>
                    <input
                      type="number"
                      step={0.1}
                      min={sub.startTime + 0.1}
                      value={Number(sub.endTime.toFixed(2))}
                      onChange={(e) =>
                        updateSubtitleTiming(
                          sub.id,
                          sub.startTime,
                          parseFloat(e.target.value) || sub.startTime + 0.5,
                          duration
                        )
                      }
                      aria-label={t(lang, 'endTime')}
                      className="w-14 rounded border border-[var(--studio-border)] bg-[var(--studio-panel)] px-1 py-0.5 text-center font-mono text-[11px] text-[var(--studio-text)]"
                    />
                  </div>
                </div>

                {/* Bengali Textarea */}
                <textarea
                  rows={2}
                  value={sub.text}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => updateSubtitleText(sub.id, e.target.value)}
                  placeholder={t(lang, 'subtitleTextPlaceholder')}
                  style={{ fontFamily: `"${sub.style.fontFamily}", "Noto Sans Bengali", sans-serif` }}
                  className="w-full resize-none rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel)] px-2 py-1.5 text-sm text-[var(--studio-text)] outline-none focus:border-indigo-500"
                />

                {/* Footer Controls */}
                <div
                  className="mt-1.5 flex items-center justify-between text-[10px] text-[var(--studio-muted)]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="font-mono">
                    {formatShortTime(sub.endTime - sub.startTime)}s
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        selectSubtitle(sub.id);
                        copySelectedSubtitles();
                      }}
                      title={t(lang, 'copy')}
                      className="rounded p-1 hover:bg-[var(--studio-panel)] hover:text-[var(--studio-text)]"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateSubtitles([sub.id])}
                      title={t(lang, 'duplicate')}
                      className="rounded px-1.5 py-0.5 text-[10px] hover:bg-[var(--studio-panel)] hover:text-[var(--studio-text)]"
                    >
                      +1
                    </button>
                    <button
                      type="button"
                      onClick={() => splitSubtitle(sub.id, currentTime)}
                      title={t(lang, 'split')}
                      className="rounded p-1 hover:bg-[var(--studio-panel)] hover:text-[var(--studio-text)]"
                    >
                      <Scissors className="h-3 w-3" />
                    </button>
                    {nextSub && (
                      <button
                        type="button"
                        onClick={() => mergeSubtitles(sub.id, nextSub.id)}
                        title={t(lang, 'mergeNext')}
                        className="rounded p-1 hover:bg-[var(--studio-panel)] hover:text-[var(--studio-text)]"
                      >
                        <Merge className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteSubtitles([sub.id])}
                      title={t(lang, 'delete')}
                      className="rounded p-1 text-red-400 hover:bg-red-500/15"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Subtitle Export Footer (SRT / ASS) */}
      {project.subtitles.length > 0 && (
        <div className="flex gap-1.5 border-t border-[var(--studio-border)] p-2">
          <button
            type="button"
            onClick={handleDownloadSrt}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] py-1.5 text-[11px] font-medium text-[var(--studio-text)] hover:border-indigo-500"
          >
            <FileDown className="h-3.5 w-3.5" />
            {t(lang, 'exportSrt')}
          </button>
          <button
            type="button"
            onClick={handleDownloadAss}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] py-1.5 text-[11px] font-medium text-[var(--studio-text)] hover:border-indigo-500"
          >
            <FileDown className="h-3.5 w-3.5" />
            {t(lang, 'exportAss')}
          </button>
        </div>
      )}
    </div>
  );
};
