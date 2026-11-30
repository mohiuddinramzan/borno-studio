import React, { useState } from 'react';
import { Plus, Trash2, Sparkles } from 'lucide-react';
import type { PresetCategory, SubtitlePreset } from '@/types';
import { usePresetStore } from '@/stores/usePresetStore';
import { useProjectStore } from '@/stores/useProjectStore';
import { useUIStore } from '@/stores/useUIStore';
import { t } from '@/utils/i18n';

const CATEGORIES: Array<{ id: 'all' | PresetCategory; bn: string; en: string }> = [
  { id: 'all', bn: 'সব', en: 'All' },
  { id: 'classic', bn: 'ক্লাসিক', en: 'Classic' },
  { id: 'viral', bn: 'ভাইরাল', en: 'Viral' },
  { id: 'cinematic', bn: 'সিনেমা', en: 'Cinema' },
  { id: 'cartoon', bn: 'কার্টুন', en: 'Cartoon' },
  { id: 'islamic', bn: 'ইসলামিক', en: 'Islamic' },
  { id: 'gaming', bn: 'গেমিং', en: 'Gaming' },
  { id: 'special', bn: 'স্পেশাল', en: 'Special' },
  { id: 'custom', bn: 'কাস্টম', en: 'Custom' },
];

export const PresetPanel: React.FC = () => {
  const [category, setCategory] = useState<'all' | PresetCategory>('all');
  const [newName, setNewName] = useState('');
  const [keepCurrentFont, setKeepCurrentFont] = useState(true);

  const getAllPresets = usePresetStore((s) => s.getAllPresets);
  const customPresets = usePresetStore((s) => s.customPresets);
  const saveCustomPreset = usePresetStore((s) => s.saveCustomPreset);
  const renameCustomPreset = usePresetStore((s) => s.renameCustomPreset);
  const deleteCustomPreset = usePresetStore((s) => s.deleteCustomPreset);

  const project = useProjectStore((s) => s.project);
  const selectedIds = useProjectStore((s) => s.selectedSubtitleIds);
  const applyStyleToSelected = useProjectStore((s) => s.applyStyleToSelected);
  const addSubtitle = useProjectStore((s) => s.addSubtitle);

  const lang = useUIStore((s) => s.settings.language);
  const currentTime = useUIStore((s) => s.currentTime);
  const addToast = useUIStore((s) => s.addToast);

  const allPresets = getAllPresets();
  void customPresets; // subscribe to updates

  const filtered = allPresets.filter((p) => category === 'all' || p.category === category);
  const activeSub = project.subtitles.find((s) => s.id === selectedIds[0]);

  const handleApply = (preset: SubtitlePreset) => {
    if (selectedIds.length === 0) {
      addSubtitle({
        startTime: currentTime,
        endTime: currentTime + 2.5,
        text: 'বাংলা সাবটাইটেল প্রিভিউ',
        style: keepCurrentFont
          ? {
              ...preset.style,
              fontFamily: project.settings.defaultFontFamily || preset.style.fontFamily,
              fontId: project.settings.defaultFontId,
            }
          : preset.style,
        animation: preset.animation,
      });
    } else {
      applyStyleToSelected(preset.style, preset.animation, preset.id, keepCurrentFont);
    }
    addToast('success', `${lang === 'bn' ? 'প্রিসেট প্রয়োগ হয়েছে' : 'Applied'}: ${lang === 'bn' ? preset.nameBn : preset.name}`);
  };

  const handleSaveCustom = async () => {
    if (!activeSub) {
      addToast('warning', t(lang, 'selectSubtitleHint'));
      return;
    }
    const saved = await saveCustomPreset(newName || 'আমার প্রিসেট', activeSub.style, activeSub.animation);
    setNewName('');
    setCategory('custom');
    addToast('success', `${lang === 'bn' ? 'কাস্টম প্রিসেট সংরক্ষিত' : 'Saved preset'}: ${saved.name}`);
  };

  return (
    <div className="flex h-full flex-col">
      {/* Category Pills */}
      <div className="flex flex-wrap gap-1 border-b border-[var(--studio-border)] p-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategory(cat.id)}
            className={`rounded-full px-2.5 py-1 text-[10px] font-semibold transition ${
              category === cat.id
                ? 'bg-indigo-600 text-white'
                : 'bg-[var(--studio-elevated)] text-[var(--studio-muted)] hover:text-[var(--studio-text)]'
            }`}
          >
            {lang === 'bn' ? cat.bn : cat.en}
          </button>
        ))}
      </div>

      {/* Keep Custom Font Option */}
      <label className="flex cursor-pointer items-center justify-between border-b border-[var(--studio-border)] bg-[var(--studio-elevated)]/30 px-2.5 py-1.5 text-[11px] text-[var(--studio-text)]">
        <span>{t(lang, 'keepCurrentFont')}</span>
        <input
          type="checkbox"
          checked={keepCurrentFont}
          onChange={(e) => setKeepCurrentFont(e.target.checked)}
          className="h-3.5 w-3.5 accent-indigo-500"
        />
      </label>

      {/* Save Current Style as Custom Preset */}
      <div className="flex gap-1.5 border-b border-[var(--studio-border)] p-2">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder={t(lang, 'presetNamePlaceholder')}
          className="min-w-0 flex-1 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel)] px-2 py-1 text-xs text-[var(--studio-text)] outline-none focus:border-indigo-500"
        />
        <button
          type="button"
          onClick={handleSaveCustom}
          title={t(lang, 'saveCurrentAsPreset')}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{lang === 'bn' ? 'সেভ' : 'Save'}</span>
        </button>
      </div>

      {/* Preset Cards Grid */}
      <div className="grid flex-1 grid-cols-1 gap-2 overflow-y-auto p-2.5">
        {filtered.map((preset) => {
          const s = preset.style;
          const bgStyle = s.backgroundEnabled
            ? {
                backgroundColor: s.backgroundColor,
                borderRadius: `${Math.min(14, s.borderRadius / 2)}px`,
                padding: '4px 10px',
              }
            : {};

          const textStyle: React.CSSProperties = {
            color: s.gradientEnabled ? 'transparent' : s.textColor,
            backgroundImage: s.gradientEnabled
              ? `linear-gradient(90deg, ${s.gradientStartColor}, ${s.gradientEndColor})`
              : undefined,
            WebkitBackgroundClip: s.gradientEnabled ? 'text' : undefined,
            fontWeight: s.fontWeight,
            textShadow: s.glowEnabled
              ? `0 0 10px ${s.glowColor}`
              : s.outlineEnabled
                ? `1px 1px 0 ${s.outlineColor}, -1px -1px 0 ${s.outlineColor}, 1px -1px 0 ${s.outlineColor}, -1px 1px 0 ${s.outlineColor}`
                : s.shadowEnabled
                  ? `0 2px 6px ${s.shadowColor}`
                  : undefined,
          };

          return (
            <div
              key={preset.id}
              className="group rounded-xl border border-[var(--studio-border)] bg-[var(--studio-elevated)]/50 p-2 transition hover:border-indigo-500"
            >
              <button
                type="button"
                onClick={() => handleApply(preset)}
                className="flex h-14 w-full items-center justify-center rounded-lg bg-gradient-to-br from-slate-900 to-slate-800 px-2"
              >
                <span style={bgStyle} className="inline-block">
                  <span style={textStyle} className="text-sm">
                    বাংলা প্রিভিউ
                  </span>
                </span>
              </button>

              <div className="mt-1.5 flex items-center justify-between gap-1 text-[11px]">
                {preset.isBuiltIn ? (
                  <span className="flex items-center gap-1 font-semibold text-[var(--studio-text)]">
                    <Sparkles className="h-3 w-3 text-indigo-400" />
                    {lang === 'bn' ? preset.nameBn : preset.name}
                  </span>
                ) : (
                  <input
                    type="text"
                    defaultValue={preset.name}
                    onBlur={(e) => renameCustomPreset(preset.id, e.target.value)}
                    className="min-w-0 flex-1 bg-transparent font-semibold text-[var(--studio-text)] outline-none focus:underline"
                  />
                )}

                <div className="flex items-center gap-1">
                  <span className="rounded bg-[var(--studio-panel)] px-1.5 py-0.5 text-[9px] uppercase text-[var(--studio-muted)]">
                    {preset.category}
                  </span>
                  {!preset.isBuiltIn && (
                    <button
                      type="button"
                      onClick={() => deleteCustomPreset(preset.id)}
                      className="rounded p-1 text-red-400 hover:bg-red-500/15"
                      aria-label={t(lang, 'delete')}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
