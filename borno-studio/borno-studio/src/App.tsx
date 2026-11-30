import React, { useEffect } from 'react';
import {
  Film,
  Subtitles,
  Type,
  Sparkles,
  FolderKanban,
  Sliders,
  X,
  AlertTriangle,
} from 'lucide-react';
import type { MobileSheet, SidebarTab } from '@/types';
import { useProjectStore } from '@/stores/useProjectStore';
import { useFontStore } from '@/stores/useFontStore';
import { usePresetStore } from '@/stores/usePresetStore';
import { useUIStore } from '@/stores/useUIStore';
import { isIndexedDBAvailable } from '@/services/database/db';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useAutosave } from '@/hooks/useAutosave';
import { TopToolbar } from '@/components/layout/TopToolbar';
import { VideoPreview } from '@/components/preview/VideoPreview';
import { MediaPanel } from '@/components/editor/MediaPanel';
import { SubtitleListPanel } from '@/components/subtitles/SubtitleListPanel';
import { FontManagerPanel } from '@/components/fonts/FontManagerPanel';
import { PresetPanel } from '@/components/styles/PresetPanel';
import { ProjectPanel } from '@/components/editor/ProjectPanel';
import { StyleInspector } from '@/components/styles/StyleInspector';
import { MultitrackTimeline } from '@/components/timeline/MultitrackTimeline';
import { ExportModal } from '@/components/export/ExportModal';
import { SettingsModal } from '@/components/common/SettingsModal';
import { ToastContainer } from '@/components/common/ToastContainer';
import { t } from '@/utils/i18n';

export const App: React.FC = () => {
  const initProjects = useProjectStore((s) => s.initProjects);
  const revokeVideoUrl = useProjectStore((s) => s.revokeVideoUrl);
  const initFonts = useFontStore((s) => s.initFonts);
  const initPresets = usePresetStore((s) => s.initPresets);

  const initSettings = useUIStore((s) => s.initSettings);
  const setStorageAvailable = useUIStore((s) => s.setStorageAvailable);
  const storageAvailable = useUIStore((s) => s.storageAvailable);
  const activeSidebarTab = useUIStore((s) => s.activeSidebarTab);
  const setActiveSidebarTab = useUIStore((s) => s.setActiveSidebarTab);
  const mobileSheet = useUIStore((s) => s.mobileSheet);
  const setMobileSheet = useUIStore((s) => s.setMobileSheet);
  const lang = useUIStore((s) => s.settings.language);

  useKeyboardShortcuts();
  useAutosave();

  useEffect(() => {
    let mounted = true;
    (async () => {
      const ok = await isIndexedDBAvailable();
      if (mounted) setStorageAvailable(ok);
      await initSettings();
      await Promise.all([initFonts(), initPresets(), initProjects()]);
    })();

    return () => {
      mounted = false;
      revokeVideoUrl();
    };
  }, [initSettings, initFonts, initPresets, initProjects, revokeVideoUrl, setStorageAvailable]);

  const sidebarItems: Array<{ id: SidebarTab; icon: React.ElementType; label: string }> = [
    { id: 'media', icon: Film, label: t(lang, 'media') },
    { id: 'subtitles', icon: Subtitles, label: t(lang, 'subtitles') },
    { id: 'fonts', icon: Type, label: t(lang, 'fonts') },
    { id: 'templates', icon: Sparkles, label: t(lang, 'templates') },
    { id: 'projects', icon: FolderKanban, label: t(lang, 'projects') },
  ];

  const renderPanel = (tab: SidebarTab | 'inspector') => {
    switch (tab) {
      case 'media':
        return <MediaPanel />;
      case 'subtitles':
        return <SubtitleListPanel />;
      case 'fonts':
        return <FontManagerPanel />;
      case 'templates':
        return <PresetPanel />;
      case 'projects':
        return <ProjectPanel />;
      case 'inspector':
        return <StyleInspector />;
    }
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--studio-bg)] text-[var(--studio-text)]">
      <TopToolbar />

      {!storageAvailable && (
        <div className="flex items-center gap-2 bg-amber-500/15 px-3 py-1.5 text-xs text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            IndexedDB storage is unavailable in this browser mode. Projects and fonts will remain
            in memory for this session; export JSON/ZIP backups to save your work.
          </span>
        </div>
      )}

      {/* Main Editor Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Left Navigation Rail */}
        <aside className="hidden w-16 shrink-0 flex-col items-center gap-1 border-r border-[var(--studio-border)] bg-[var(--studio-panel)] py-2 md:flex">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const active = activeSidebarTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSidebarTab(item.id)}
                className={`flex w-14 flex-col items-center gap-1 rounded-xl px-1.5 py-2 text-[10px] font-medium transition ${
                  active
                    ? 'bg-indigo-600/20 text-indigo-400'
                    : 'text-[var(--studio-muted)] hover:bg-[var(--studio-elevated)] hover:text-[var(--studio-text)]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Desktop Left Drawer Panel */}
        <aside className="hidden w-72 shrink-0 flex-col border-r border-[var(--studio-border)] bg-[var(--studio-panel)] md:flex lg:w-80">
          <div className="border-b border-[var(--studio-border)] px-3 py-2 text-xs font-bold uppercase tracking-wider text-[var(--studio-muted)]">
            {sidebarItems.find((i) => i.id === activeSidebarTab)?.label}
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">{renderPanel(activeSidebarTab)}</div>
        </aside>

        {/* Center Video Preview */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <VideoPreview />
        </main>

        {/* Desktop Right Style Inspector */}
        <aside className="hidden w-72 shrink-0 flex-col border-l border-[var(--studio-border)] bg-[var(--studio-panel)] xl:flex xl:w-80">
          <div className="border-b border-[var(--studio-border)] px-3 py-2 text-xs font-bold uppercase tracking-wider text-[var(--studio-muted)]">
            {t(lang, 'inspector')}
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            <StyleInspector />
          </div>
        </aside>
      </div>

      {/* Bottom Multitrack Timeline */}
      <MultitrackTimeline />

      {/* Mobile Bottom Tab Bar */}
      <nav className="flex shrink-0 items-center justify-around border-t border-[var(--studio-border)] bg-[var(--studio-panel)] px-1 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] xl:hidden">
        {sidebarItems.map((item) => {
          const Icon = item.icon;
          const active = mobileSheet === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setMobileSheet(active ? 'none' : (item.id as MobileSheet))}
              className={`flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium md:hidden ${
                active ? 'text-indigo-400' : 'text-[var(--studio-muted)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileSheet(mobileSheet === 'inspector' ? 'none' : 'inspector')}
          className={`flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[10px] font-semibold ${
            mobileSheet === 'inspector' ? 'text-indigo-400' : 'text-[var(--studio-muted)]'
          }`}
        >
          <Sliders className="h-4 w-4" />
          <span>{t(lang, 'inspector')}</span>
        </button>
      </nav>

      {/* Mobile / Tablet Slide-Up Bottom Sheet */}
      {mobileSheet !== 'none' && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/50 xl:hidden">
          <div
            className="flex-1"
            onClick={() => setMobileSheet('none')}
            aria-hidden="true"
          />
          <div className="flex h-[72dvh] max-h-[82%] flex-col rounded-t-2xl border-t border-[var(--studio-border)] bg-[var(--studio-panel)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--studio-border)] px-4 py-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--studio-text)]">
                {mobileSheet === 'inspector'
                  ? t(lang, 'inspector')
                  : sidebarItems.find((i) => i.id === mobileSheet)?.label}
              </span>
              <button
                type="button"
                onClick={() => setMobileSheet('none')}
                className="rounded-lg p-1 text-[var(--studio-muted)] hover:bg-[var(--studio-elevated)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">{renderPanel(mobileSheet)}</div>
          </div>
        </div>
      )}

      <ExportModal />
      <SettingsModal />
      <ToastContainer />
    </div>
  );
};

export default App;
