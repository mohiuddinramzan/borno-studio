import { create } from 'zustand';
import type { AnimationConfig, SubtitlePreset, SubtitleStyle } from '@/types';
import { db } from '@/services/database/db';
import { generateId } from '@/utils/id';
import { BUILT_IN_PRESETS } from '@/features/presets/builtInPresets';

interface PresetState {
  customPresets: SubtitlePreset[];
  initPresets: () => Promise<void>;
  getAllPresets: () => SubtitlePreset[];
  saveCustomPreset: (
    name: string,
    style: SubtitleStyle,
    animation?: Partial<AnimationConfig>
  ) => Promise<SubtitlePreset>;
  renameCustomPreset: (id: string, name: string) => Promise<void>;
  deleteCustomPreset: (id: string) => Promise<void>;
}

export const usePresetStore = create<PresetState>((set, get) => ({
  customPresets: [],

  initPresets: async () => {
    try {
      const stored = await db.presets.toArray();
      set({ customPresets: stored.filter((p) => !p.isBuiltIn) });
    } catch {
      set({ customPresets: [] });
    }
  },

  getAllPresets: () => [...BUILT_IN_PRESETS, ...get().customPresets],

  saveCustomPreset: async (name, style, animation) => {
    const trimmed = name.trim() || `Custom Preset ${get().customPresets.length + 1}`;
    const preset: SubtitlePreset = {
      id: generateId('preset'),
      name: trimmed,
      nameBn: trimmed,
      category: 'custom',
      isBuiltIn: false,
      style: structuredClone(style),
      animation: animation ? structuredClone(animation) : undefined,
    };
    try {
      await db.presets.put(preset);
    } catch {
      // Session fallback
    }
    set((s) => ({ customPresets: [preset, ...s.customPresets] }));
    return preset;
  },

  renameCustomPreset: async (id, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((s) => ({
      customPresets: s.customPresets.map((p) =>
        p.id === id ? { ...p, name: trimmed, nameBn: trimmed } : p
      ),
    }));
    try {
      await db.presets.update(id, { name: trimmed, nameBn: trimmed });
    } catch {
      // Ignore
    }
  },

  deleteCustomPreset: async (id) => {
    set((s) => ({
      customPresets: s.customPresets.filter((p) => p.id !== id),
    }));
    try {
      await db.presets.delete(id);
    } catch {
      // Ignore
    }
  },
}));
