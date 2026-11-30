import type { ProjectRecord } from '@/types';
import { DEFAULT_ANIMATION_CONFIG, DEFAULT_SUBTITLE_STYLE, PROJECT_SCHEMA_VERSION } from '@/stores/useProjectStore';
import { BUILT_IN_PRESETS } from '@/features/presets/builtInPresets';
import { generateId } from '@/utils/id';

export function createSampleBengaliProject(): ProjectRecord {
  const track1Id = generateId('track');
  const track2Id = generateId('track');
  const now = Date.now();

  const viralYellow = BUILT_IN_PRESETS.find((p) => p.id === 'preset_bold_yellow')?.style ?? DEFAULT_SUBTITLE_STYLE;
  const elegantGreen = BUILT_IN_PRESETS.find((p) => p.id === 'preset_elegant_green')?.style ?? DEFAULT_SUBTITLE_STYLE;
  const gradientStyle = BUILT_IN_PRESETS.find((p) => p.id === 'preset_gradient_caption')?.style ?? DEFAULT_SUBTITLE_STYLE;

  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: generateId('proj'),
    name: 'বর্ণ স্টুডিও ডেমো প্রজেক্ট',
    createdAt: now,
    updatedAt: now,
    tracks: [
      { id: track1Id, name: 'মূল সাবটাইটেল', visible: true, locked: false, order: 0 },
      { id: track2Id, name: 'শিরোনাম লেয়ার', visible: true, locked: false, order: 1 },
    ],
    subtitles: [
      {
        id: generateId('sub'),
        trackId: track1Id,
        text: 'নিহান আজ নতুন এক অভিযানে যাচ্ছে!',
        startTime: 0.2,
        endTime: 2.8,
        style: { ...viralYellow, positionPreset: 'bottom', positionY: 82 },
        presetId: 'preset_bold_yellow',
        animation: { ...DEFAULT_ANIMATION_CONFIG, inType: 'pop-up', outType: 'fade-out', duration: 0.3 },
        wordStyles: [
          { wordIndex: 0, color: '#38bdf8', fontSizeScale: 1.15 },
          { wordIndex: 4, color: '#ffffff', highlightColor: '#dc2626' },
        ],
      },
      {
        id: generateId('sub'),
        trackId: track1Id,
        text: 'বাংলা ভাষার সৌন্দর্য ও সঠিক যুক্তাক্ষরের পরীক্ষা।',
        startTime: 2.9,
        endTime: 5.8,
        style: { ...elegantGreen, positionPreset: 'bottom', positionY: 84 },
        presetId: 'preset_elegant_green',
        animation: { ...DEFAULT_ANIMATION_CONFIG, inType: 'slide-up', outType: 'fade-out', duration: 0.35 },
        wordStyles: [],
      },
      {
        id: generateId('sub'),
        trackId: track2Id,
        text: 'বর্ণ স্টুডিও — প্রফেশনাল এডিটর',
        startTime: 0.5,
        endTime: 4.5,
        style: { ...gradientStyle, fontSize: 38, positionPreset: 'top', positionY: 14 },
        presetId: 'preset_gradient_caption',
        animation: { ...DEFAULT_ANIMATION_CONFIG, inType: 'highlight-sweep', outType: 'fade-out', duration: 0.45 },
        wordStyles: [],
      },
    ],
    fontIds: [],
    settings: {
      aspectRatio: '16:9',
      defaultFontFamily: 'Noto Sans Bengali',
      fps: 30,
    },
  };
}
