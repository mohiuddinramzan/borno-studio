import React, { useRef, useState } from 'react';
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  Italic,
  Underline,
  RotateCcw,
  Upload,
  Layers,
  FolderOpen,
} from 'lucide-react';
import type {
  AnimationType,
  GradientDirection,
  InspectorTab,
  VerticalPreset,
} from '@/types';
import { useProjectStore } from '@/stores/useProjectStore';
import { SYSTEM_BENGALI_FONTS, useFontStore } from '@/stores/useFontStore';
import { useUIStore } from '@/stores/useUIStore';
import { ANIMATION_LABELS } from '@/features/animation/animationEngine';
import { splitWords } from '@/utils/validation';
import { BENGALI_PREVIEW_SENTENCE_1, t } from '@/utils/i18n';
import { FONT_FILE_ACCEPT } from '@/utils/fontArchive';

const ANIMATION_IN_TYPES: AnimationType[] = [
  'none',
  'fade-in',
  'pop-up',
  'bounce',
  'slide-up',
  'slide-down',
  'zoom-in',
  'typewriter',
  'word-by-word',
  'letter-by-letter',
  'highlight-sweep',
  'shake',
];

const ANIMATION_OUT_TYPES: AnimationType[] = [
  'none',
  'fade-out',
  'slide-down',
  'slide-up',
  'pop-up',
  'zoom-in',
  'shake',
];

export const StyleInspector: React.FC = () => {
  const project = useProjectStore((s) => s.project);
  const selectedIds = useProjectStore((s) => s.selectedSubtitleIds);
  const updateSubtitleStyle = useProjectStore((s) => s.updateSubtitleStyle);
  const updateSubtitleAnimation = useProjectStore((s) => s.updateSubtitleAnimation);
  const updateWordStyle = useProjectStore((s) => s.updateWordStyle);
  const addFontReference = useProjectStore((s) => s.addFontReference);
  const applyFontToAllSubtitles = useProjectStore((s) => s.applyFontToAllSubtitles);
  const updateProjectSettings = useProjectStore((s) => s.updateProjectSettings);

  const customFonts = useFontStore((s) => s.fonts);
  const uploadFonts = useFontStore((s) => s.uploadFonts);
  const activeTab = useUIStore((s) => s.activeInspectorTab);
  const setActiveTab = useUIStore((s) => s.setActiveInspectorTab);
  const setActiveSidebarTab = useUIStore((s) => s.setActiveSidebarTab);
  const setMobileSheet = useUIStore((s) => s.setMobileSheet);
  const addToast = useUIStore((s) => s.addToast);
  const settings = useUIStore((s) => s.settings);
  const lang = settings.language;

  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingFont, setUploadingFont] = useState(false);
  const [selectedWordIdx, setSelectedWordIdx] = useState<number>(0);

  const sub = project.subtitles.find((s) => s.id === selectedIds[0]);

  const tabs: Array<{ id: InspectorTab; label: string }> = [
    { id: 'text', label: t(lang, 'tabText') },
    { id: 'style', label: t(lang, 'tabStyle') },
    { id: 'effects', label: t(lang, 'tabEffects') },
    { id: 'animation', label: t(lang, 'tabAnimation') },
    { id: 'position', label: t(lang, 'tabPosition') },
    { id: 'words', label: t(lang, 'tabWords') },
  ];

  if (!sub) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center text-xs text-[var(--studio-muted)]">
        <p>{t(lang, 'selectSubtitleHint')}</p>
      </div>
    );
  }

  const s = sub.style;
  const a = sub.animation;
  const patchStyle = (patch: Partial<typeof s>) => {
    selectedIds.forEach((id) => updateSubtitleStyle(id, patch));
  };
  const patchAnim = (patch: Partial<typeof a>) => {
    selectedIds.forEach((id) => updateSubtitleAnimation(id, patch));
  };

  const words = splitWords(sub.text);
  const safeWordIdx = Math.min(selectedWordIdx, Math.max(0, words.length - 1));
  const currentWordOverride = sub.wordStyles.find((w) => w.wordIndex === safeWordIdx);

  return (
    <div className="flex h-full flex-col">
      {/* Inspector Sub-tabs */}
      <div className="grid grid-cols-3 gap-1 border-b border-[var(--studio-border)] p-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
              activeTab === tab.id
                ? 'bg-indigo-600 text-white'
                : 'bg-[var(--studio-elevated)] text-[var(--studio-muted)] hover:text-[var(--studio-text)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Inspector Content */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3 text-xs">
        {activeTab === 'text' && (
          <>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <label className="text-[11px] font-semibold text-[var(--studio-muted)]">
                  {t(lang, 'fontFamily')}
                </label>
                <div className="flex items-center gap-1">
                  <input
                    ref={fontInputRef}
                    type="file"
                    multiple
                    accept={FONT_FILE_ACCEPT}
                    className="hidden"
                    onChange={async (e) => {
                      const files = e.target.files ? Array.from(e.target.files) : [];
                      if (files.length === 0) return;
                      setUploadingFont(true);
                      try {
                        const hadNoCustom = customFonts.length === 0;
                        const { uploaded, errors } = await uploadFonts(
                          files,
                          settings.maxFontUploadMB
                        );
                        for (const f of uploaded) {
                          addFontReference(f.id);
                        }
                        if (uploaded.length > 0) {
                          const first = uploaded[0];
                          patchStyle({ fontFamily: first.familyName, fontId: first.id });
                          if (hadNoCustom || first.isDefault) {
                            updateProjectSettings({
                              defaultFontFamily: first.familyName,
                              defaultFontId: first.id,
                            });
                          }
                          addToast(
                            'success',
                            lang === 'bn'
                              ? `"${first.displayName}" ফন্ট আপলোড ও প্রয়োগ হয়েছে`
                              : `Uploaded and applied "${first.displayName}"`
                          );
                        }
                        for (const err of errors) {
                          addToast('error', err);
                        }
                      } finally {
                        setUploadingFont(false);
                        if (fontInputRef.current) fontInputRef.current.value = '';
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingFont}
                    onClick={() => fontInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                  >
                    <Upload className="h-3 w-3" />
                    {uploadingFont ? '...' : t(lang, 'uploadQuickFont')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSidebarTab('fonts');
                      setMobileSheet('fonts');
                    }}
                    title={t(lang, 'manageFonts')}
                    aria-label={t(lang, 'manageFonts')}
                    className="inline-flex items-center rounded-md border border-[var(--studio-border)] bg-[var(--studio-elevated)] p-1 text-[var(--studio-muted)] hover:border-indigo-500 hover:text-[var(--studio-text)]"
                  >
                    <FolderOpen className="h-3 w-3" />
                  </button>
                </div>
              </div>

              <select
                value={s.fontFamily}
                onChange={(e) => {
                  const fam = e.target.value;
                  const found = customFonts.find((f) => f.familyName === fam);
                  if (found) addFontReference(found.id);
                  patchStyle({ fontFamily: fam, fontId: found?.id });
                }}
                className="w-full rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel)] px-2.5 py-1.5 text-xs text-[var(--studio-text)]"
              >
                {customFonts.length > 0 && (
                  <optgroup label={t(lang, 'customFonts')}>
                    {customFonts.map((f) => (
                      <option key={f.id} value={f.familyName}>
                        {f.displayName} ({f.format.toUpperCase()})
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label={t(lang, 'systemFonts')}>
                  {SYSTEM_BENGALI_FONTS.map((sf) => (
                    <option key={sf.familyName} value={sf.familyName}>
                      {sf.displayName}
                    </option>
                  ))}
                </optgroup>
              </select>

              {/* Live Font Preview Strip */}
              <div
                className="truncate rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)]/50 px-2.5 py-1.5 text-xs text-[var(--studio-text)]"
                style={{ fontFamily: `"${s.fontFamily}", "Noto Sans Bengali", sans-serif` }}
              >
                {sub.text.trim() || BENGALI_PREVIEW_SENTENCE_1}
              </div>

              {project.subtitles.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const matched = customFonts.find((f) => f.familyName === s.fontFamily);
                    applyFontToAllSubtitles(s.fontFamily, matched?.id ?? s.fontId);
                    addToast(
                      'success',
                      lang === 'bn'
                        ? `সব সাবটাইটেলে "${matched?.displayName || s.fontFamily}" ফন্ট প্রয়োগ হয়েছে`
                        : `Applied "${matched?.displayName || s.fontFamily}" to all subtitles`
                    );
                  }}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)]/60 px-2 py-1 text-[10px] font-semibold text-[var(--studio-text)] transition hover:border-indigo-500 hover:text-indigo-300"
                >
                  <Layers className="h-3 w-3" />
                  {t(lang, 'applyToAllSubtitles')}
                </button>
              )}
            </div>

            <SliderField
              label={t(lang, 'fontSize')}
              value={s.fontSize}
              min={18}
              max={120}
              unit="px"
              onChange={(v) => patchStyle({ fontSize: v })}
            />

            <SliderField
              label={t(lang, 'fontWeight')}
              value={s.fontWeight}
              min={300}
              max={900}
              step={100}
              onChange={(v) => patchStyle({ fontWeight: v })}
            />

            {/* Alignment + Italic/Underline */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1">
                {(['left', 'center', 'right'] as const).map((al) => {
                  const Icon = al === 'left' ? AlignLeft : al === 'center' ? AlignCenter : AlignRight;
                  return (
                    <button
                      key={al}
                      type="button"
                      onClick={() => patchStyle({ textAlign: al })}
                      className={`rounded-lg border p-1.5 ${
                        s.textAlign === al
                          ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
                          : 'border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-muted)]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => patchStyle({ italic: !s.italic })}
                  className={`rounded-lg border p-1.5 ${
                    s.italic
                      ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
                      : 'border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-muted)]'
                  }`}
                >
                  <Italic className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => patchStyle({ underline: !s.underline })}
                  className={`rounded-lg border p-1.5 ${
                    s.underline
                      ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
                      : 'border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-muted)]'
                  }`}
                >
                  <Underline className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <SliderField
              label={t(lang, 'letterSpacing')}
              value={s.letterSpacing}
              min={-2}
              max={12}
              step={0.5}
              unit="px"
              onChange={(v) => patchStyle({ letterSpacing: v })}
            />

            <SliderField
              label={t(lang, 'lineHeight')}
              value={s.lineHeight}
              min={0.9}
              max={2.2}
              step={0.05}
              onChange={(v) => patchStyle({ lineHeight: v })}
            />

            <SliderField
              label={t(lang, 'opacity')}
              value={Math.round(s.textOpacity * 100)}
              min={10}
              max={100}
              unit="%"
              onChange={(v) => patchStyle({ textOpacity: v / 100 })}
            />

            <SliderField
              label={t(lang, 'rotation')}
              value={s.rotation}
              min={-45}
              max={45}
              unit="°"
              onChange={(v) => patchStyle({ rotation: v })}
            />
          </>
        )}

        {activeTab === 'style' && (
          <>
            <ColorRow
              label={t(lang, 'textColor')}
              value={s.textColor}
              onChange={(v) => patchStyle({ textColor: v })}
            />

            <ToggleSection
              label={t(lang, 'gradientText')}
              checked={s.gradientEnabled}
              onToggle={(v) => patchStyle({ gradientEnabled: v })}
            >
              <div className="grid grid-cols-2 gap-2">
                <ColorRow
                  label="Start"
                  value={s.gradientStartColor}
                  onChange={(v) => patchStyle({ gradientStartColor: v })}
                />
                <ColorRow
                  label="End"
                  value={s.gradientEndColor}
                  onChange={(v) => patchStyle({ gradientEndColor: v })}
                />
              </div>
              <select
                value={s.gradientDirection}
                onChange={(e) => patchStyle({ gradientDirection: e.target.value as GradientDirection })}
                className="w-full rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel)] px-2 py-1 text-xs"
              >
                <option value="horizontal">Horizontal</option>
                <option value="vertical">Vertical</option>
                <option value="diagonal">Diagonal</option>
              </select>
            </ToggleSection>

            <ToggleSection
              label={t(lang, 'backgroundBox')}
              checked={s.backgroundEnabled}
              onToggle={(v) => patchStyle({ backgroundEnabled: v })}
            >
              <ColorRow
                label={t(lang, 'backgroundColor')}
                value={s.backgroundColor}
                onChange={(v) => patchStyle({ backgroundColor: v })}
              />
              <SliderField
                label={t(lang, 'opacity')}
                value={Math.round(s.backgroundOpacity * 100)}
                min={5}
                max={100}
                unit="%"
                onChange={(v) => patchStyle({ backgroundOpacity: v / 100 })}
              />
              <SliderField
                label={`${t(lang, 'padding')} X`}
                value={s.paddingX}
                min={0}
                max={60}
                unit="px"
                onChange={(v) => patchStyle({ paddingX: v })}
              />
              <SliderField
                label={`${t(lang, 'padding')} Y`}
                value={s.paddingY}
                min={0}
                max={40}
                unit="px"
                onChange={(v) => patchStyle({ paddingY: v })}
              />
              <SliderField
                label={t(lang, 'borderRadius')}
                value={s.borderRadius}
                min={0}
                max={40}
                unit="px"
                onChange={(v) => patchStyle({ borderRadius: v })}
              />
            </ToggleSection>
          </>
        )}

        {activeTab === 'effects' && (
          <>
            <ToggleSection
              label={t(lang, 'outline')}
              checked={s.outlineEnabled}
              onToggle={(v) => patchStyle({ outlineEnabled: v })}
            >
              <ColorRow
                label="Color"
                value={s.outlineColor}
                onChange={(v) => patchStyle({ outlineColor: v })}
              />
              <SliderField
                label={t(lang, 'outlineWidth')}
                value={s.outlineWidth}
                min={0.5}
                max={14}
                step={0.5}
                unit="px"
                onChange={(v) => patchStyle({ outlineWidth: v })}
              />
            </ToggleSection>

            <ToggleSection
              label={t(lang, 'shadow')}
              checked={s.shadowEnabled}
              onToggle={(v) => patchStyle({ shadowEnabled: v })}
            >
              <ColorRow
                label="Color"
                value={s.shadowColor.startsWith('#') ? s.shadowColor : '#000000'}
                onChange={(v) => patchStyle({ shadowColor: v })}
              />
              <SliderField
                label="Blur"
                value={s.shadowBlur}
                min={0}
                max={32}
                unit="px"
                onChange={(v) => patchStyle({ shadowBlur: v })}
              />
              <SliderField
                label="Offset X"
                value={s.shadowOffsetX}
                min={-15}
                max={15}
                unit="px"
                onChange={(v) => patchStyle({ shadowOffsetX: v })}
              />
              <SliderField
                label="Offset Y"
                value={s.shadowOffsetY}
                min={-15}
                max={15}
                unit="px"
                onChange={(v) => patchStyle({ shadowOffsetY: v })}
              />
            </ToggleSection>

            <ToggleSection
              label={t(lang, 'glow')}
              checked={s.glowEnabled}
              onToggle={(v) => patchStyle({ glowEnabled: v })}
            >
              <ColorRow
                label="Glow Color"
                value={s.glowColor}
                onChange={(v) => patchStyle({ glowColor: v })}
              />
              <SliderField
                label="Glow Radius"
                value={s.glowBlur}
                min={4}
                max={45}
                unit="px"
                onChange={(v) => patchStyle({ glowBlur: v })}
              />
            </ToggleSection>
          </>
        )}

        {activeTab === 'animation' && (
          <>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[var(--studio-muted)]">
                {t(lang, 'animationIn')}
              </label>
              <select
                value={a.inType}
                onChange={(e) => patchAnim({ inType: e.target.value as AnimationType })}
                className="w-full rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel)] px-2.5 py-1.5 text-xs text-[var(--studio-text)]"
              >
                {ANIMATION_IN_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {lang === 'bn' ? ANIMATION_LABELS[type].bn : ANIMATION_LABELS[type].en}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[var(--studio-muted)]">
                {t(lang, 'animationOut')}
              </label>
              <select
                value={a.outType}
                onChange={(e) => patchAnim({ outType: e.target.value as AnimationType })}
                className="w-full rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel)] px-2.5 py-1.5 text-xs text-[var(--studio-text)]"
              >
                {ANIMATION_OUT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {lang === 'bn' ? ANIMATION_LABELS[type].bn : ANIMATION_LABELS[type].en}
                  </option>
                ))}
              </select>
            </div>

            <SliderField
              label={t(lang, 'animDuration')}
              value={a.duration}
              min={0.1}
              max={2.0}
              step={0.05}
              unit="s"
              onChange={(v) => patchAnim({ duration: v })}
            />

            <SliderField
              label={t(lang, 'animDelay')}
              value={a.delay}
              min={0}
              max={1.5}
              step={0.05}
              unit="s"
              onChange={(v) => patchAnim({ delay: v })}
            />

            <SliderField
              label={t(lang, 'animIntensity')}
              value={a.intensity}
              min={0.2}
              max={2.0}
              step={0.1}
              unit="x"
              onChange={(v) => patchAnim({ intensity: v })}
            />
          </>
        )}

        {activeTab === 'position' && (
          <>
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold text-[var(--studio-muted)]">
                {t(lang, 'positionPreset')}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'top', label: t(lang, 'top'), y: 14 },
                    { id: 'center', label: t(lang, 'center'), y: 50 },
                    { id: 'bottom', label: t(lang, 'bottom'), y: 85 },
                    { id: 'custom', label: t(lang, 'custom'), y: s.positionY },
                  ] as Array<{ id: VerticalPreset; label: string; y: number }>
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => patchStyle({ positionPreset: p.id, positionY: p.y })}
                    className={`rounded-lg border py-1.5 text-xs font-semibold ${
                      s.positionPreset === p.id
                        ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
                        : 'border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-muted)]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <SliderField
              label={t(lang, 'horizontalPos')}
              value={s.positionX}
              min={10}
              max={90}
              unit="%"
              onChange={(v) => patchStyle({ positionX: v })}
            />

            <SliderField
              label={t(lang, 'verticalPos')}
              value={s.positionY}
              min={8}
              max={92}
              unit="%"
              onChange={(v) => patchStyle({ positionPreset: 'custom', positionY: v })}
            />
          </>
        )}

        {activeTab === 'words' && (
          <div className="space-y-3">
            <p className="text-[11px] text-[var(--studio-muted)]">{t(lang, 'wordStylingHint')}</p>

            <div className="flex flex-wrap gap-1.5">
              {words.map((word, idx) => {
                const ws = sub.wordStyles.find((w) => w.wordIndex === idx);
                const isSelected = safeWordIdx === idx;
                return (
                  <button
                    key={`${idx}-${word}`}
                    type="button"
                    onClick={() => setSelectedWordIdx(idx)}
                    className={`rounded-lg border px-2.5 py-1 text-sm transition ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-600/25 text-white'
                        : ws
                          ? 'border-amber-500/50 bg-amber-500/10 text-[var(--studio-text)]'
                          : 'border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-text)]'
                    }`}
                  >
                    {word}
                  </button>
                );
              })}
            </div>

            {words.length > 0 && (
              <div className="space-y-2.5 rounded-xl border border-[var(--studio-border)] bg-[var(--studio-elevated)]/40 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-indigo-400">“{words[safeWordIdx]}”</span>
                  <button
                    type="button"
                    onClick={() => updateWordStyle(sub.id, safeWordIdx, null)}
                    className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] text-[var(--studio-muted)] hover:bg-[var(--studio-panel)] hover:text-[var(--studio-text)]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {t(lang, 'resetWordStyle')}
                  </button>
                </div>

                <ColorRow
                  label={t(lang, 'textColor')}
                  value={currentWordOverride?.color || s.textColor}
                  onChange={(v) => updateWordStyle(sub.id, safeWordIdx, { color: v })}
                />

                <ColorRow
                  label="Highlight Pill"
                  value={currentWordOverride?.highlightColor || '#dc2626'}
                  onChange={(v) => updateWordStyle(sub.id, safeWordIdx, { highlightColor: v })}
                />

                <div>
                  <label className="mb-1 block text-[11px] text-[var(--studio-muted)]">
                    {t(lang, 'wordFont')}
                  </label>
                  <select
                    value={currentWordOverride?.fontFamily || ''}
                    onChange={(e) => {
                      const fam = e.target.value;
                      if (!fam) {
                        updateWordStyle(sub.id, safeWordIdx, {
                          fontFamily: undefined,
                          fontId: undefined,
                        });
                        return;
                      }
                      const found = customFonts.find((f) => f.familyName === fam);
                      if (found) addFontReference(found.id);
                      updateWordStyle(sub.id, safeWordIdx, {
                        fontFamily: fam,
                        fontId: found?.id,
                      });
                    }}
                    className="w-full rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel)] px-2 py-1 text-xs text-[var(--studio-text)]"
                  >
                    <option value="">{t(lang, 'inheritSubtitleFont')}</option>
                    {customFonts.length > 0 && (
                      <optgroup label={t(lang, 'customFonts')}>
                        {customFonts.map((f) => (
                          <option key={f.id} value={f.familyName}>
                            {f.displayName} ({f.format.toUpperCase()})
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label={t(lang, 'systemFonts')}>
                      {SYSTEM_BENGALI_FONTS.map((sf) => (
                        <option key={sf.familyName} value={sf.familyName}>
                          {sf.displayName}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <SliderField
                  label="Word Scale"
                  value={Math.round((currentWordOverride?.fontSizeScale ?? 1) * 100)}
                  min={75}
                  max={180}
                  unit="%"
                  onChange={(v) =>
                    updateWordStyle(sub.id, safeWordIdx, { fontSizeScale: v / 100 })
                  }
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const SliderField: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step = 1, unit = '', onChange }) => (
  <div>
    <div className="mb-1 flex items-center justify-between text-[11px]">
      <span className="text-[var(--studio-muted)]">{label}</span>
      <span className="font-mono font-semibold text-[var(--studio-text)]">
        {Number(value.toFixed(2))}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="h-1.5 w-full cursor-pointer"
    />
  </div>
);

const ColorRow: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
}> = ({ label, value, onChange }) => (
  <div className="flex items-center justify-between gap-2">
    <span className="text-[11px] text-[var(--studio-muted)]">{label}</span>
    <div className="flex items-center gap-1.5">
      <input
        type="color"
        value={value.startsWith('#') ? value : '#ffffff'}
        onChange={(e) => onChange(e.target.value)}
        className="h-6 w-8 cursor-pointer rounded border border-[var(--studio-border)] bg-transparent p-0"
      />
      <span className="w-16 font-mono text-[10px] uppercase text-[var(--studio-muted)]">
        {value.slice(0, 7)}
      </span>
    </div>
  </div>
);

const ToggleSection: React.FC<{
  label: string;
  checked: boolean;
  onToggle: (v: boolean) => void;
  children: React.ReactNode;
}> = ({ label, checked, onToggle, children }) => (
  <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-elevated)]/40 p-2.5">
    <label className="flex cursor-pointer items-center justify-between">
      <span className="text-xs font-semibold text-[var(--studio-text)]">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onToggle(e.target.checked)}
        className="h-4 w-4 accent-indigo-500"
      />
    </label>
    {checked && <div className="mt-2.5 space-y-2.5 border-t border-[var(--studio-border)] pt-2.5">{children}</div>}
  </div>
);
