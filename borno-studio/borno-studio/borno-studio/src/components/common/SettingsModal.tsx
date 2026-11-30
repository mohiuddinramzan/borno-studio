import React from 'react';
import { X, Keyboard } from 'lucide-react';
import { useUIStore } from '@/stores/useUIStore';
import { t } from '@/utils/i18n';

export const SettingsModal: React.FC = () => {
  const isOpen = useUIStore((s) => s.isSettingsModalOpen);
  const setOpen = useUIStore((s) => s.setSettingsModalOpen);
  const settings = useUIStore((s) => s.settings);
  const updateSettings = useUIStore((s) => s.updateSettings);

  if (!isOpen) return null;
  const lang = settings.language;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-[var(--studio-border)] bg-[var(--studio-panel)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--studio-border)] px-5 py-3.5">
          <h2 className="text-sm font-bold text-[var(--studio-text)]">{t(lang, 'settings')}</h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-lg p-1.5 text-[var(--studio-muted)] hover:bg-[var(--studio-elevated)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          <div className="flex items-center justify-between">
            <span>{t(lang, 'theme')}</span>
            <select
              value={settings.theme}
              onChange={(e) => updateSettings({ theme: e.target.value as 'dark' | 'light' })}
              className="rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2.5 py-1.5"
            >
              <option value="dark">{t(lang, 'darkMode')}</option>
              <option value="light">{t(lang, 'lightMode')}</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <span>{t(lang, 'language')}</span>
            <select
              value={settings.language}
              onChange={(e) => updateSettings({ language: e.target.value as 'bn' | 'en' })}
              className="rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2.5 py-1.5"
            >
              <option value="bn">বাংলা (Bengali)</option>
              <option value="en">English</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <span>{t(lang, 'maxVideoSize')}</span>
            <input
              type="number"
              min={50}
              max={2048}
              value={settings.maxVideoUploadMB}
              onChange={(e) =>
                updateSettings({ maxVideoUploadMB: Math.max(50, parseInt(e.target.value, 10) || 500) })
              }
              className="w-24 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2 py-1 text-right font-mono"
            />
          </div>

          <div className="flex items-center justify-between">
            <span>{t(lang, 'maxFontSize')}</span>
            <input
              type="number"
              min={5}
              max={100}
              value={settings.maxFontUploadMB}
              onChange={(e) =>
                updateSettings({ maxFontUploadMB: Math.max(5, Math.min(100, parseInt(e.target.value, 10) || 25)) })
              }
              className="w-24 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2 py-1 text-right font-mono"
            />
          </div>

          <label className="flex cursor-pointer items-center justify-between">
            <span>{t(lang, 'autosave')}</span>
            <input
              type="checkbox"
              checked={settings.autosaveEnabled}
              onChange={(e) => updateSettings({ autosaveEnabled: e.target.checked })}
              className="h-4 w-4 accent-indigo-500"
            />
          </label>

          <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-elevated)]/50 p-3">
            <div className="mb-2 flex items-center gap-1.5 font-bold text-[var(--studio-text)]">
              <Keyboard className="h-3.5 w-3.5 text-indigo-400" />
              {t(lang, 'shortcutsTitle')}
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[var(--studio-muted)]">
              <span>Space</span>
              <span className="text-right text-[var(--studio-text)]">Play / Pause</span>
              <span>Ctrl + Z / Ctrl + Shift + Z</span>
              <span className="text-right text-[var(--studio-text)]">Undo / Redo</span>
              <span>Ctrl + C / Ctrl + V</span>
              <span className="text-right text-[var(--studio-text)]">Copy / Paste</span>
              <span>Delete</span>
              <span className="text-right text-[var(--studio-text)]">Delete Selected</span>
              <span>← / → (Shift for 1s)</span>
              <span className="text-right text-[var(--studio-text)]">Timeline Seek</span>
              <span>Ctrl + S</span>
              <span className="text-right text-[var(--studio-text)]">Save Project</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
