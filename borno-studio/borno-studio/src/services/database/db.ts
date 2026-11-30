import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  FontRecord,
  ProjectRecord,
  SubtitlePreset,
  VideoAssetRecord,
} from '@/types';

export class BornoStudioDatabase extends Dexie {
  projects!: Table<ProjectRecord, string>;
  videos!: Table<VideoAssetRecord, string>;
  fonts!: Table<FontRecord, string>;
  presets!: Table<SubtitlePreset, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super('BornoStudioDB');
    this.version(1).stores({
      projects: 'id, name, updatedAt, createdAt',
      videos: 'id, fileName, createdAt',
      fonts: 'id, familyName, displayName, isDefault, createdAt',
      presets: 'id, name, category, isBuiltIn',
      settings: 'id',
    });
  }
}

export const db = new BornoStudioDatabase();

export const DEFAULT_APP_SETTINGS: AppSettings = {
  id: 'app-settings',
  theme: 'dark',
  language: 'bn',
  maxVideoUploadMB: 500,
  maxFontUploadMB: 25,
  autosaveEnabled: true,
  autosaveIntervalMs: 3000,
  snapEnabled: true,
};

export async function isIndexedDBAvailable(): Promise<boolean> {
  try {
    if (typeof indexedDB === 'undefined') return false;
    await db.open();
    return true;
  } catch {
    return false;
  }
}

export async function loadAppSettings(): Promise<AppSettings> {
  try {
    const existing = await db.settings.get('app-settings');
    if (existing) return { ...DEFAULT_APP_SETTINGS, ...existing };
    await db.settings.put(DEFAULT_APP_SETTINGS);
    return DEFAULT_APP_SETTINGS;
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export async function saveAppSettings(settings: Partial<AppSettings>): Promise<AppSettings> {
  const current = await loadAppSettings();
  const merged: AppSettings = { ...current, ...settings, id: 'app-settings' };
  try {
    await db.settings.put(merged);
  } catch {
    // Graceful degradation if storage is blocked
  }
  return merged;
}
