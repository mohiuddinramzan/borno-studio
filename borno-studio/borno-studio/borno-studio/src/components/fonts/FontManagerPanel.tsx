import React, { useRef, useState } from 'react';
import {
  Upload,
  Search,
  Star,
  Trash2,
  Check,
  ShieldAlert,
  Type,
  Layers,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type { FontFormat } from '@/types';
import { SYSTEM_BENGALI_FONTS, useFontStore } from '@/stores/useFontStore';
import { useProjectStore } from '@/stores/useProjectStore';
import { useUIStore } from '@/stores/useUIStore';
import {
  BENGALI_PREVIEW_SENTENCE_1,
  BENGALI_PREVIEW_SENTENCE_2,
  t,
} from '@/utils/i18n';
import { FONT_FILE_ACCEPT } from '@/utils/fontArchive';
import { formatFileSize } from '@/utils/validation';

type FormatFilter = 'all' | FontFormat;

export const FontManagerPanel: React.FC = () => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [previewText, setPreviewText] = useState('');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);

  const fonts = useFontStore((s) => s.fonts);
  const loadedFontIds = useFontStore((s) => s.loadedFontIds);
  const failedFontIds = useFontStore((s) => s.failedFontIds);
  const uploadFonts = useFontStore((s) => s.uploadFonts);
  const setDefaultFont = useFontStore((s) => s.setDefaultFont);
  const deleteFont = useFontStore((s) => s.deleteFont);
  const renameFont = useFontStore((s) => s.renameFont);

  const project = useProjectStore((s) => s.project);
  const selectedIds = useProjectStore((s) => s.selectedSubtitleIds);
  const updateSubtitleStyle = useProjectStore((s) => s.updateSubtitleStyle);
  const updateProjectSettings = useProjectStore((s) => s.updateProjectSettings);
  const applyFontToAllSubtitles = useProjectStore((s) => s.applyFontToAllSubtitles);
  const clearDeletedFontReferences = useProjectStore((s) => s.clearDeletedFontReferences);
  const addFontReference = useProjectStore((s) => s.addFontReference);

  const settings = useUIStore((s) => s.settings);
  const addToast = useUIStore((s) => s.addToast);
  const lang = settings.language;

  const selectedSub = project.subtitles.find((s) => s.id === selectedIds[0]);

  const handleUpload = async (fileList: FileList | File[] | null) => {
    const files = fileList ? Array.from(fileList) : [];
    if (files.length === 0) return;

    setUploading(true);
    try {
      const hadNoCustomFonts = fonts.length === 0;
      const { uploaded, errors } = await uploadFonts(files, settings.maxFontUploadMB);

      for (const f of uploaded) {
        addFontReference(f.id);
      }

      if (uploaded.length > 0) {
        const primary = uploaded[0];
        if (hadNoCustomFonts || primary.isDefault) {
          updateProjectSettings({
            defaultFontFamily: primary.familyName,
            defaultFontId: primary.id,
          });
        }
        if (selectedIds.length > 0) {
          selectedIds.forEach((id) =>
            updateSubtitleStyle(id, { fontFamily: primary.familyName, fontId: primary.id })
          );
        }

        addToast(
          'success',
          lang === 'bn'
            ? `${uploaded.length}টি কাস্টম ফন্ট সফলভাবে যুক্ত হয়েছে${selectedIds.length > 0 ? ` (${primary.displayName} প্রয়োগ হয়েছে)` : ''}`
            : `Uploaded ${uploaded.length} custom font(s)${selectedIds.length > 0 ? ` (applied ${primary.displayName})` : ''}`
        );
      }

      for (const err of errors) {
        addToast('error', err);
      }
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const applyFont = (familyName: string, displayName: string, fontId?: string) => {
    if (fontId) addFontReference(fontId);
    if (selectedIds.length > 0) {
      selectedIds.forEach((id) => updateSubtitleStyle(id, { fontFamily: familyName, fontId }));
      addToast('info', `${lang === 'bn' ? 'ফন্ট প্রয়োগ হয়েছে' : 'Applied font'}: ${displayName}`);
    } else {
      updateProjectSettings({ defaultFontFamily: familyName, defaultFontId: fontId });
      addToast(
        'info',
        `${lang === 'bn' ? 'ডিফল্ট ফন্ট সেট হয়েছে' : 'Default font set'}: ${displayName}`
      );
    }
  };

  const applyFontToAll = (familyName: string, displayName: string, fontId?: string) => {
    applyFontToAllSubtitles(familyName, fontId);
    addToast(
      'success',
      lang === 'bn'
        ? `সব সাবটাইটেলে "${displayName}" ফন্ট প্রয়োগ হয়েছে`
        : `Applied "${displayName}" to all subtitles`
    );
  };

  const handleDeleteFont = async (fontId: string) => {
    const remaining = fonts.filter((f) => f.id !== fontId);
    const nextDefault = remaining.find((f) => f.isDefault) || remaining[0];
    await deleteFont(fontId);
    if (nextDefault && !nextDefault.isDefault) {
      await setDefaultFont(nextDefault.id);
    }
    clearDeletedFontReferences(
      fontId,
      nextDefault ? nextDefault.familyName : 'Noto Sans Bengali',
      nextDefault?.id
    );
  };

  const query = search.trim().toLowerCase();
  const filteredCustom = fonts.filter((f) => {
    const matchesFormat = formatFilter === 'all' || f.format === formatFilter;
    const matchesQuery =
      !query ||
      f.displayName.toLowerCase().includes(query) ||
      f.familyName.toLowerCase().includes(query) ||
      f.fileName.toLowerCase().includes(query);
    return matchesFormat && matchesQuery;
  });
  const filteredSystem = SYSTEM_BENGALI_FONTS.filter(
    (f) =>
      !query ||
      f.displayName.toLowerCase().includes(query) ||
      f.familyName.toLowerCase().includes(query)
  );

  const activePreviewLine1 = previewText.trim() || BENGALI_PREVIEW_SENTENCE_1;
  const showSecondPreviewLine = !previewText.trim();

  return (
    <div className="flex h-full flex-col gap-2.5 overflow-y-auto p-3">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={FONT_FILE_ACCEPT}
        className="hidden"
        onChange={(e) => handleUpload(e.target.files)}
      />

      {/* Drag & Drop + Click Upload Zone */}
      <button
        type="button"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          void handleUpload(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed p-4 text-center transition ${
          isDragging
            ? 'border-indigo-400 bg-indigo-500/20'
            : 'border-[var(--studio-border)] bg-[var(--studio-elevated)]/60 hover:border-indigo-500 hover:bg-indigo-500/10'
        }`}
      >
        <Upload className="h-5 w-5 text-indigo-400" />
        <span className="text-xs font-semibold text-[var(--studio-text)]">
          {uploading
            ? lang === 'bn'
              ? 'ফন্ট লোড হচ্ছে...'
              : 'Loading fonts...'
            : t(lang, 'uploadFonts')}
        </span>
        <span className="text-[10px] text-[var(--studio-muted)]">
          {t(lang, 'fontFormatsHint')}
        </span>
        <span className="text-[10px] text-[var(--studio-muted)]/80">
          {t(lang, 'dropFontsHint')}
        </span>
      </button>

      {/* Search + Custom Preview Text */}
      <div className="space-y-1.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--studio-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(lang, 'searchFonts')}
            className="w-full rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--studio-text)] outline-none focus:border-indigo-500"
          />
        </div>

        <input
          type="text"
          value={previewText}
          onChange={(e) => setPreviewText(e.target.value)}
          placeholder={t(lang, 'fontPreviewPlaceholder')}
          aria-label={t(lang, 'fontPreviewPlaceholder')}
          className="w-full rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel)] px-2.5 py-1.5 text-xs text-[var(--studio-text)] outline-none focus:border-indigo-500"
        />
      </div>

      {/* Format Filter Pills (shown when custom fonts exist) */}
      {fonts.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {(['all', 'ttf', 'otf', 'woff', 'woff2'] as FormatFilter[]).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => setFormatFilter(fmt)}
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase transition ${
                formatFilter === fmt
                  ? 'bg-indigo-600 text-white'
                  : 'bg-[var(--studio-elevated)] text-[var(--studio-muted)] hover:text-[var(--studio-text)]'
              }`}
            >
              {fmt === 'all' ? t(lang, 'allFormats') : fmt}
            </button>
          ))}
        </div>
      )}

      {/* Licensing notice */}
      <div className="flex items-start gap-2 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)]/40 p-2 text-[10px] text-[var(--studio-muted)]">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
        <span>{t(lang, 'fontLicenseNotice')}</span>
      </div>

      {/* Uploaded Custom Fonts */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--studio-muted)]">
          <span>{t(lang, 'customFonts')}</span>
          <span>{filteredCustom.length}</span>
        </div>

        {filteredCustom.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--studio-border)] p-3 text-center text-[11px] text-[var(--studio-muted)]">
            {t(lang, 'noCustomFonts')}
          </div>
        ) : (
          filteredCustom.map((font) => {
            const isActive = selectedSub?.style.fontFamily === font.familyName;
            const isLoaded = loadedFontIds.includes(font.id);
            const isFailed = failedFontIds.includes(font.id);

            return (
              <div
                key={font.id}
                className={`rounded-xl border p-2.5 transition ${
                  isActive
                    ? 'border-indigo-500 bg-indigo-500/10'
                    : 'border-[var(--studio-border)] bg-[var(--studio-elevated)]/40'
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between gap-1">
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    {isFailed ? (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
                    ) : isLoaded ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : null}
                    <input
                      type="text"
                      defaultValue={font.displayName}
                      onBlur={(e) => renameFont(font.id, e.target.value)}
                      aria-label="Font display name"
                      className="min-w-0 flex-1 bg-transparent text-xs font-bold text-[var(--studio-text)] outline-none focus:underline"
                    />
                  </div>
                  <span className="rounded bg-[var(--studio-panel)] px-1.5 py-0.5 font-mono text-[9px] uppercase text-[var(--studio-muted)]">
                    {font.format}
                  </span>
                </div>

                {/* Live Unicode Shaping Preview */}
                <button
                  type="button"
                  onClick={() => applyFont(font.familyName, font.displayName, font.id)}
                  className="mb-2 block w-full rounded-lg bg-[var(--studio-panel)] p-2 text-left transition hover:ring-1 hover:ring-indigo-500"
                >
                  <p
                    className="text-sm leading-snug text-[var(--studio-text)]"
                    style={{ fontFamily: `"${font.familyName}", "Noto Sans Bengali", sans-serif` }}
                  >
                    {activePreviewLine1}
                  </p>
                  {showSecondPreviewLine && (
                    <p
                      className="mt-1 text-xs leading-snug text-[var(--studio-muted)]"
                      style={{ fontFamily: `"${font.familyName}", "Noto Sans Bengali", sans-serif` }}
                    >
                      {BENGALI_PREVIEW_SENTENCE_2}
                    </p>
                  )}
                </button>

                {/* Primary Apply Actions */}
                <div className="mb-2 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyFont(font.familyName, font.displayName, font.id)}
                    className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                      isActive
                        ? 'bg-indigo-600 text-white'
                        : 'border border-[var(--studio-border)] bg-[var(--studio-panel)] text-[var(--studio-text)] hover:border-indigo-500'
                    }`}
                  >
                    <Check className="h-3 w-3" />
                    {t(lang, 'applyFont')}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFontToAll(font.familyName, font.displayName, font.id)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel)] px-2 py-1 text-[10px] font-semibold text-[var(--studio-text)] transition hover:border-indigo-500 hover:text-indigo-300"
                  >
                    <Layers className="h-3 w-3" />
                    {t(lang, 'applyToAllSubtitles')}
                  </button>
                </div>

                <div className="flex items-center justify-between text-[10px] text-[var(--studio-muted)]">
                  <span>{formatFileSize(font.fileSize)}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDefaultFont(font.id);
                        updateProjectSettings({
                          defaultFontFamily: font.familyName,
                          defaultFontId: font.id,
                        });
                      }}
                      className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 ${
                        font.isDefault
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'hover:bg-[var(--studio-panel)]'
                      }`}
                    >
                      <Star className="h-3 w-3" />
                      {font.isDefault ? t(lang, 'defaultFont') : t(lang, 'setDefault')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteFont(font.id)}
                      className="rounded p-1 text-red-400 hover:bg-red-500/15"
                      aria-label={t(lang, 'delete')}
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

      {/* System Bengali Fonts */}
      <div className="space-y-1.5 pt-1">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--studio-muted)]">
          {t(lang, 'systemFonts')}
        </div>
        {filteredSystem.map((sf) => {
          const isActive = selectedSub?.style.fontFamily === sf.familyName;
          return (
            <div
              key={sf.familyName}
              className={`flex flex-col rounded-xl border p-2 transition ${
                isActive
                  ? 'border-indigo-500 bg-indigo-500/10'
                  : 'border-[var(--studio-border)] bg-[var(--studio-elevated)]/30 hover:border-indigo-500/50'
              }`}
            >
              <button
                type="button"
                onClick={() => applyFont(sf.familyName, sf.displayName)}
                className="flex w-full flex-col text-left"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--studio-text)]">
                  <span className="flex items-center gap-1.5">
                    <Type className="h-3.5 w-3.5 text-indigo-400" />
                    {sf.displayName}
                  </span>
                  {isActive && <Check className="h-3.5 w-3.5 text-indigo-400" />}
                </div>
                <span
                  className="mt-1 text-xs text-[var(--studio-muted)]"
                  style={{ fontFamily: `"${sf.familyName}", sans-serif` }}
                >
                  {activePreviewLine1}
                </span>
              </button>

              {project.subtitles.length > 1 && (
                <div className="mt-1.5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => applyFontToAll(sf.familyName, sf.displayName)}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-[var(--studio-muted)] hover:bg-[var(--studio-panel)] hover:text-[var(--studio-text)]"
                  >
                    <Layers className="h-2.5 w-2.5" />
                    {t(lang, 'applyToAllSubtitles')}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
