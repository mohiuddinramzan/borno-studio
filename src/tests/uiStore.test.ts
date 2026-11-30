import { describe, it, expect, beforeEach } from 'vitest';
import { db, DEFAULT_APP_SETTINGS } from '@/services/database/db';
import { useUIStore, __resetUISettingsStateForTests } from '@/stores/useUIStore';

describe('useUIStore — settings persistence & language switching', () => {
  beforeEach(async () => {
    await db.settings.clear();
    __resetUISettingsStateForTests();
    useUIStore.setState({ settings: { ...DEFAULT_APP_SETTINGS } });
  });

  it('toggleLanguage updates state synchronously and persists asynchronously', async () => {
    const pending = useUIStore.getState().toggleLanguage();
    expect(useUIStore.getState().settings.language).toBe('en'); // immediate, not after IndexedDB
    await pending;
    expect((await db.settings.get('app-settings'))?.language).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('a stale initial settings load does not overwrite a language change made while it was loading', async () => {
    const init = useUIStore.getState().initSettings(); // starts loading 'bn' from IndexedDB
    await useUIStore.getState().toggleLanguage(); // user switches to 'en' before init resolves
    await init;

    expect(useUIStore.getState().settings.language).toBe('en');
    expect((await db.settings.get('app-settings'))?.language).toBe('en');
  });

  it('keeps stored settings the user did not touch (e.g. theme) when a change races with the initial load', async () => {
    await db.settings.put({ ...DEFAULT_APP_SETTINGS, theme: 'light' });

    const init = useUIStore.getState().initSettings();
    await useUIStore.getState().toggleLanguage();
    await init;

    const state = useUIStore.getState().settings;
    expect(state.language).toBe('en');
    expect(state.theme).toBe('light');
    const stored = await db.settings.get('app-settings');
    expect(stored?.language).toBe('en');
    expect(stored?.theme).toBe('light');
  });

  it('applies rapid consecutive toggles in order and persists the final value', async () => {
    await Promise.all([
      useUIStore.getState().toggleLanguage(),
      useUIStore.getState().toggleLanguage(),
      useUIStore.getState().toggleLanguage(),
    ]);
    expect(useUIStore.getState().settings.language).toBe('en');
    expect((await db.settings.get('app-settings'))?.language).toBe('en');
  });

  it('restores persisted settings on a normal startup with no user changes', async () => {
    await db.settings.put({ ...DEFAULT_APP_SETTINGS, language: 'en', theme: 'light' });
    await useUIStore.getState().initSettings();
    expect(useUIStore.getState().settings.language).toBe('en');
    expect(useUIStore.getState().settings.theme).toBe('light');
  });
});
