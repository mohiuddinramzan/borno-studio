import React, { useState } from 'react';
import {
  Undo2,
  Redo2,
  Save,
  Settings,
  Download,
  Sun,
  Moon,
  Languages,
  Check,
  Loader2,
  Type,
} from 'lucide-react';
import { useProjectStore } from '@/stores/useProjectStore';
import { useFontStore } from '@/stores/useFontStore';
import { useUIStore } from '@/stores/useUIStore';
import { t } from '@/utils/i18n';

export const TopToolbar: React.FC = () => {
  const project = useProjectStore((s) => s.project);
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const pastLen = useProjectStore((s) => s.past.length);
  const futureLen = useProjectStore((s) => s.future.length);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const saveProjectNow = useProjectStore((s) => s.saveProjectNow);
  const renameProject = useProjectStore((s) => s.renameProject);

  const settings = useUIStore((s) => s.settings);
  const toggleTheme = useUIStore((s) => s.toggleTheme);
  const toggleLanguage = useUIStore((s) => s.toggleLanguage);
  const setExportModalOpen = useUIStore((s) => s.setExportModalOpen);
  const setSettingsModalOpen = useUIStore((s) => s.setSettingsModalOpen);
  const setActiveSidebarTab = useUIStore((s) => s.setActiveSidebarTab);
  const setMobileSheet = useUIStore((s) => s.setMobileSheet);
  const addToast = useUIStore((s) => s.addToast);
  const customFontCount = useFontStore((s) => s.fonts.length);

  const lang = settings.language;
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(project.name);

  const commitName = async () => {
    setEditingName(false);
    if (nameDraft.trim() && nameDraft.trim() !== project.name) {
      await renameProject(project.id, nameDraft.trim());
    }
  };

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--studio-border)] bg-[var(--studio-panel)] px-3 py-2">
      {/* Left: Brand & Project Name */}
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-base font-extrabold text-white shadow-sm">
          ব
        </div>
        <div className="hidden sm:block">
          <div className="text-xs font-bold leading-tight tracking-tight text-[var(--studio-text)]">
            {t(lang, 'appName')}
          </div>
          <div className="text-[10px] text-[var(--studio-muted)]">Bangla Subtitle Studio</div>
        </div>
        <div className="hidden h-5 w-px bg-[var(--studio-border)] sm:block" />
        {editingName ? (
          <input
            type="text"
            value={nameDraft}
            autoFocus
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitName();
              if (e.key === 'Escape') {
                setNameDraft(project.name);
                setEditingName(false);
              }
            }}
            className="w-36 rounded-md border border-indigo-500 bg-[var(--studio-elevated)] px-2 py-1 text-xs font-medium text-[var(--studio-text)] outline-none sm:w-48"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setNameDraft(project.name);
              setEditingName(true);
            }}
            title={t(lang, 'rename')}
            className="hidden max-w-[140px] truncate rounded-md px-2 py-1 text-xs font-semibold text-[var(--studio-text)] hover:bg-[var(--studio-elevated)] sm:inline-block sm:max-w-[200px]"
          >
            {project.name}
          </button>
        )}
      </div>

      {/* Center: Undo / Redo / Save Status */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={undo}
          disabled={pastLen === 0}
          title={`${t(lang, 'undo')} (Ctrl+Z)`}
          aria-label={t(lang, 'undo')}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-[var(--studio-text)] transition hover:bg-[var(--studio-elevated)] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Undo2 className="h-4 w-4" />
          <span className="hidden lg:inline">{t(lang, 'undo')}</span>
        </button>

        <button
          type="button"
          onClick={redo}
          disabled={futureLen === 0}
          title={`${t(lang, 'redo')} (Ctrl+Shift+Z)`}
          aria-label={t(lang, 'redo')}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-[var(--studio-text)] transition hover:bg-[var(--studio-elevated)] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Redo2 className="h-4 w-4" />
          <span className="hidden lg:inline">{t(lang, 'redo')}</span>
        </button>

        <button
          type="button"
          onClick={async () => {
            await saveProjectNow();
            addToast('success', lang === 'bn' ? 'প্রজেক্ট সংরক্ষিত হয়েছে' : 'Project saved');
          }}
          title={`${t(lang, 'saveNow')} (Ctrl+S)`}
          className="ml-1 inline-flex items-center gap-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--studio-text)] hover:border-indigo-500/60"
        >
          {saveStatus === 'saving' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
          ) : saveStatus === 'saved' ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Save className="h-3.5 w-3.5 text-amber-400" />
          )}
          <span className="hidden md:inline">
            {saveStatus === 'saving'
              ? t(lang, 'saving')
              : saveStatus === 'saved'
                ? t(lang, 'saved')
                : t(lang, 'unsaved')}
          </span>
        </button>
      </div>

      {/* Right: Fonts, Language, Theme, Settings, Export */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        <button
          type="button"
          onClick={() => {
            setActiveSidebarTab('fonts');
            setMobileSheet('fonts');
          }}
          title={t(lang, 'uploadFonts')}
          aria-label={t(lang, 'fonts')}
          className="relative inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2 py-1.5 text-xs font-semibold text-indigo-300 transition hover:bg-indigo-500/25"
        >
          <Type className="h-3.5 w-3.5" />
          <span>{t(lang, 'fonts')}</span>
          {customFontCount > 0 && (
            <span className="rounded-full bg-indigo-600 px-1 text-[9px] font-bold text-white">
              {customFontCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={toggleLanguage}
          title={t(lang, 'language')}
          aria-label={t(lang, 'language')}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-[var(--studio-text)] hover:bg-[var(--studio-elevated)]"
        >
          <Languages className="h-4 w-4 text-indigo-400" />
          <span>{lang === 'bn' ? 'বাং' : 'EN'}</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          title={settings.theme === 'dark' ? t(lang, 'lightMode') : t(lang, 'darkMode')}
          aria-label={t(lang, 'theme')}
          className="rounded-lg p-1.5 text-[var(--studio-text)] hover:bg-[var(--studio-elevated)]"
        >
          {settings.theme === 'dark' ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4 text-indigo-500" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSettingsModalOpen(true)}
          title={t(lang, 'settings')}
          aria-label={t(lang, 'settings')}
          className="rounded-lg p-1.5 text-[var(--studio-text)] hover:bg-[var(--studio-elevated)]"
        >
          <Settings className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => setExportModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t(lang, 'exportVideo')}</span>
          <span className="sm:hidden">MP4</span>
        </button>
      </div>
    </header>
  );
};
