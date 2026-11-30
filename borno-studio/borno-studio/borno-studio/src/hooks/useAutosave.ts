import { useEffect, useRef } from 'react';
import { useProjectStore } from '@/stores/useProjectStore';
import { useUIStore } from '@/stores/useUIStore';

export function useAutosave() {
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const projectUpdatedAt = useProjectStore((s) => s.project.updatedAt);
  const saveProjectNow = useProjectStore((s) => s.saveProjectNow);
  const autosaveEnabled = useUIStore((s) => s.settings.autosaveEnabled);
  const autosaveIntervalMs = useUIStore((s) => s.settings.autosaveIntervalMs);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!autosaveEnabled || saveStatus !== 'unsaved') return;

    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
    }

    timerRef.current = window.setTimeout(() => {
      saveProjectNow();
    }, autosaveIntervalMs);

    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [autosaveEnabled, autosaveIntervalMs, saveStatus, projectUpdatedAt, saveProjectNow]);
}
