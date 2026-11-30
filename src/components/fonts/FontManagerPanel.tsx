import React, { useRef, useState } from 'react';
import { Upload, Search, Star, Trash2, Check, ShieldAlert, Type } from 'lucide-react';
import { SYSTEM_BENGALI_FONTS, useFontStore } from '@/stores/useFontStore';
import { useProjectStore } from '@/stores/useProjectStore';
import { useUIStore } from '@/stores/useUIStore';
import {
  BENGALI_PREVIEW_SENTENCE_1,
  BENGALI_PREVIEW_SENTENCE_2,
  t,
} from '@/utils/i18n';
import { formatFileSize } from '@/utils/validation';

export const FontManagerPanel: React.FC = () => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);

  const fonts = useFontStore((s) => s.fonts);
  const uploadFonts = useFontStore((s) => s.uploadFonts);
  const setDefaultFont = useFontStore((s) => s.setDefaultFont);
  const deleteFont = useFontStore((s) => s.deleteFont);
  const renameFont = useFontStore((s) => s.renameFont);

  const project = useProjectStore((s) => s.project);
  const selectedIds = useProjectStore((s) => s.selectedSubtitleIds);
  const updateSubtitleStyle = useProjectStore((s) => s.updateSubtitleStyle);
  const updateProjectSettings = useProjectStore((s) => s.updateProjectSettings);
  const addFontReference = useProjectStore((s) => s.addFontReference);

  const settings = useUIStore((s) => s.settings);
  const addToast = useUIStore((s) => s.addToast);
  const lang = settings.language;

  const selectedSub = project.subtitles.find((s) => s.id === selectedIds[0]);

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      const { uploaded, errors } = await uploadFonts(Array.from(fileList), settings.maxFontUploadMB);
      for (const f of uploaded) {
        addFontReference(f.id);
      }
      if (uploaded.length > 0) {
        addToast(
          'success',
          lang === 'bn'
            ? `${uploaded.length}টি বাংলা ফন্ট সফলভাবে যুক্ত হয়েছে`
            : `Uploaded ${uploaded.length} Bengali font(s)`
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

  const applyFont = (familyName: string, fontId?: string) => {
    if (fontId) addFontReference(fontId);
    if (selectedIds.length > 0) {
      selectedIds.forEach((id) => updateSubtitleStyle(id, { fontFamily: familyName, fontId }));
      addToast('info', `${lang === 'bn' ? 'ফন্ট প্রয়োগ হয়েছে' : 'Applied font'}: ${familyName}`);
    } else {
      updateProjectSettings({ defaultFontFamily: familyName, defaultFontId: fontId });
    }
  };

  const query = search.trim().toLowerCase();
  const filteredCustom = fonts.filter(
    (f) =>
      !query ||
      f.displayName.toLowerCase().includes(query) ||
      f.familyName.toLowerCase().includes(query) ||
      f.fileName.toLowerCase().includes(query)
  );
  const filteredSystem = SYSTEM_BENGALI_FONTS.filter(
    (f) =>
      !query ||
      f.displayName.toLowerCase().includes(query) ||
      f.familyName.toLowerCase().includes(query)
  );

  return (
    <div className="flex h-full flex-col gap-2.5 overflow-y-auto p-3">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
        className="hidden"
        onChange={(e) => handleUpload(e.target.files)}
      />

      <button
        type="button"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
        className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-[var(--studio-border)] bg-[var(--studio-elevated)]/60 p-4 text-center transition hover:border-indigo-500 hover:bg-indigo-500/10"
      >
        <Upload className="h-5 w-5 text-indigo-400" />
        <span className="text-xs font-semibold text-[var(--studio-text)]">
          {uploading ? 'Loading fonts...' : t(lang, 'uploadFonts')}
        </span>
        <span className="text-[10px] text-[var(--studio-muted)]">{t(lang, 'fontFormatsHint')}</span>
      </button>

      {/* Search */}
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
                  <input
                    type="text"
                    defaultValue={font.displayName}
                    onBlur={(e) => renameFont(font.id, e.target.value)}
                    aria-label="Font display name"
                    className="min-w-0 flex-1 bg-transparent text-xs font-bold text-[var(--studio-text)] outline-none focus:underline"
                  />
                  <span className="rounded bg-[var(--studio-panel)] px-1.5 py-0.5 font-mono text-[9px] uppercase text-[var(--studio-muted)]">
                    {font.format}
                  </span>
                </div>

                {/* Live Bengali Unicode Shaping Preview */}
                <button
                  type="button"
                  onClick={() => applyFont(font.familyName, font.id)}
                  className="mb-2 block w-full rounded-lg bg-[var(--studio-panel)] p-2 text-left transition hover:ring-1 hover:ring-indigo-500"
                >
                  <p
                    className="text-sm leading-snug text-[var(--studio-text)]"
                    style={{ fontFamily: `"${font.familyName}", "Noto Sans Bengali", sans-serif` }}
                  >
                    {BENGALI_PREVIEW_SENTENCE_1}
                  </p>
                  <p
                    className="mt-1 text-xs leading-snug text-[var(--studio-muted)]"
                    style={{ fontFamily: `"${font.familyName}", "Noto Sans Bengali", sans-serif` }}
                  >
                    {BENGALI_PREVIEW_SENTENCE_2}
                  </p>
                </button>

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
                      onClick={() => deleteFont(font.id)}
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
            <button
              key={sf.familyName}
              type="button"
              onClick={() => applyFont(sf.familyName)}
              className={`flex w-full flex-col rounded-xl border p-2 text-left transition ${
                isActive
                  ? 'border-indigo-500 bg-indigo-500/10'
                  : 'border-[var(--studio-border)] bg-[var(--studio-elevated)]/30 hover:border-indigo-500/50'
              }`}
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
                {BENGALI_PREVIEW_SENTENCE_1}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
