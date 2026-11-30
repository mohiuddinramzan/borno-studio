import { useEffect } from 'react';
import { useProjectStore } from '@/stores/useProjectStore';
import { useUIStore } from '@/stores/useUIStore';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

export function useKeyboardShortcuts() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const typing = isTypingTarget(e.target);
      const isMod = e.ctrlKey || e.metaKey;

      // Undo: Ctrl+Z (when not inside a text input so native text undo still works)
      if (isMod && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        useProjectStore.getState().undo();
        return;
      }

      // Redo: Ctrl+Shift+Z or Ctrl+Y
      if (
        ((isMod && e.shiftKey && e.key.toLowerCase() === 'z') ||
          (isMod && e.key.toLowerCase() === 'y')) &&
        !typing
      ) {
        e.preventDefault();
        useProjectStore.getState().redo();
        return;
      }

      // Save: Ctrl+S
      if (isMod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        useProjectStore.getState().saveProjectNow();
        return;
      }

      if (typing) return;

      // Space: Play / Pause
      if (e.code === 'Space') {
        e.preventDefault();
        useUIStore.getState().togglePlay();
        return;
      }

      // Delete / Backspace: Delete selected subtitle(s)
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const selected = useProjectStore.getState().selectedSubtitleIds;
        if (selected.length > 0) {
          e.preventDefault();
          useProjectStore.getState().deleteSubtitles(selected);
        }
        return;
      }

      // Copy: Ctrl+C
      if (isMod && e.key.toLowerCase() === 'c') {
        const selected = useProjectStore.getState().selectedSubtitleIds;
        if (selected.length > 0) {
          e.preventDefault();
          useProjectStore.getState().copySelectedSubtitles();
        }
        return;
      }

      // Paste: Ctrl+V
      if (isMod && e.key.toLowerCase() === 'v') {
        const clip = useProjectStore.getState().clipboardSubtitles;
        if (clip.length > 0) {
          e.preventDefault();
          useProjectStore.getState().pasteSubtitles(useUIStore.getState().currentTime);
        }
        return;
      }

      // Arrow keys: Fine timeline movement (0.1s, or 1s with Shift)
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const step = e.shiftKey ? 1.0 : 0.1;
        const { currentTime, requestSeek } = useUIStore.getState();
        requestSeek(Math.max(0, currentTime - step));
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const step = e.shiftKey ? 1.0 : 0.1;
        const { currentTime, duration, requestSeek } = useUIStore.getState();
        requestSeek(Math.min(duration, currentTime + step));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
