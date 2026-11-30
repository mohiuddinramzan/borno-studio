import { create } from 'zustand';
import type {
  AppSettings,
  InspectorTab,
  MobileSheet,
  SidebarTab,
  ToastMessage,
} from '@/types';
import { DEFAULT_APP_SETTINGS, loadAppSettings, saveAppSettings } from '@/services/database/db';
import { generateId } from '@/utils/id';

interface UIState {
  settings: AppSettings;
  storageAvailable: boolean;
  activeSidebarTab: SidebarTab;
  activeInspectorTab: InspectorTab;
  mobileSheet: MobileSheet;
  isExportModalOpen: boolean;
  isSettingsModalOpen: boolean;

  // Playback & Preview state (intentionally kept outside undo history)
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  playbackRate: number;
  isMuted: boolean;
  previewZoom: number; // 0.5..2.0
  timelineZoom: number; // pixels per second: 20..300
  seekRequest: { time: number; nonce: number } | null;

  toasts: ToastMessage[];

  // Actions
  initSettings: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  toggleTheme: () => Promise<void>;
  toggleLanguage: () => Promise<void>;
  setStorageAvailable: (available: boolean) => void;
  setActiveSidebarTab: (tab: SidebarTab) => void;
  setActiveInspectorTab: (tab: InspectorTab) => void;
  setMobileSheet: (sheet: MobileSheet) => void;
  setExportModalOpen: (open: boolean) => void;
  setSettingsModalOpen: (open: boolean) => void;

  setCurrentTime: (time: number) => void;
  setDuration: (duration: number) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  setPlaybackRate: (rate: number) => void;
  setIsMuted: (muted: boolean) => void;
  setPreviewZoom: (zoom: number) => void;
  setTimelineZoom: (zoom: number) => void;
  requestSeek: (time: number) => void;

  addToast: (type: ToastMessage['type'], message: string) => void;
  removeToast: (id: string) => void;
}

/**
 * Settings are loaded from IndexedDB asynchronously at startup. If the user changes a setting
 * (e.g. toggles the language) before that initial load finishes, the stale loaded value must NOT
 * overwrite the newer change. `userPatches` remembers every change made by the user in this
 * session so initSettings() can layer them on top of whatever it loaded. Persistence writes only
 * the changed keys and is serialized so rapid updates are stored in order.
 */
let userPatches: Partial<AppSettings> = {};
let persistQueue: Promise<unknown> = Promise.resolve();

function applySettingsSideEffects(next: AppSettings) {
  applyThemeClass(next.theme);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next.language;
  }
}

/** Test helper: resets module-level bookkeeping so tests do not leak state into each other. */
export function __resetUISettingsStateForTests(): void {
  userPatches = {};
  persistQueue = Promise.resolve();
}

function applyThemeClass(theme: 'dark' | 'light') {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export const useUIStore = create<UIState>((set, get) => ({
  settings: DEFAULT_APP_SETTINGS,
  storageAvailable: true,
  activeSidebarTab: 'subtitles',
  activeInspectorTab: 'text',
  mobileSheet: 'none',
  isExportModalOpen: false,
  isSettingsModalOpen: false,

  currentTime: 0,
  duration: 30,
  isPlaying: false,
  playbackRate: 1,
  isMuted: false,
  previewZoom: 1,
  timelineZoom: 80,
  seekRequest: null,

  toasts: [],

  initSettings: async () => {
    const loaded = await loadAppSettings();
    // Changes the user made while the load was in flight take priority over the stored values.
    const merged: AppSettings = { ...loaded, ...userPatches, id: 'app-settings' };
    applySettingsSideEffects(merged);
    set({ settings: merged });
  },

  updateSettings: async (patch) => {
    userPatches = { ...userPatches, ...patch };
    // Update UI state immediately so the interface never waits on (or loses to) IndexedDB.
    const optimistic: AppSettings = { ...get().settings, ...patch, id: 'app-settings' };
    applySettingsSideEffects(optimistic);
    set({ settings: optimistic });

    // Persist only the changed keys, serialized behind any in-flight write.
    const write = persistQueue.then(() => saveAppSettings(patch));
    persistQueue = write.catch(() => undefined);
    await write.catch(() => undefined);
  },

  toggleTheme: async () => {
    const next = get().settings.theme === 'dark' ? 'light' : 'dark';
    await get().updateSettings({ theme: next });
  },

  toggleLanguage: async () => {
    const next = get().settings.language === 'bn' ? 'en' : 'bn';
    await get().updateSettings({ language: next });
  },

  setStorageAvailable: (available) => set({ storageAvailable: available }),
  setActiveSidebarTab: (tab) => set({ activeSidebarTab: tab }),
  setActiveInspectorTab: (tab) => set({ activeInspectorTab: tab }),
  setMobileSheet: (sheet) => set({ mobileSheet: sheet }),
  setExportModalOpen: (open) => set({ isExportModalOpen: open }),
  setSettingsModalOpen: (open) => set({ isSettingsModalOpen: open }),

  setCurrentTime: (time) => set({ currentTime: Math.max(0, time) }),
  setDuration: (duration) => set({ duration: Math.max(1, duration) }),
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  togglePlay: () => set((s) => ({ isPlaying: !s.isPlaying })),
  setPlaybackRate: (rate) => set({ playbackRate: rate }),
  setIsMuted: (muted) => set({ isMuted: muted }),
  setPreviewZoom: (zoom) => set({ previewZoom: Math.max(0.5, Math.min(2.0, zoom)) }),
  setTimelineZoom: (zoom) => set({ timelineZoom: Math.max(20, Math.min(300, zoom)) }),
  requestSeek: (time) =>
    set({
      currentTime: Math.max(0, time),
      seekRequest: { time: Math.max(0, time), nonce: Date.now() + Math.random() },
    }),

  addToast: (type, message) => {
    const id = generateId('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-4), { id, type, message }] }));
    setTimeout(() => {
      get().removeToast(id);
    }, 4500);
  },

  removeToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
