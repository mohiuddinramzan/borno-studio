export const MIN_SUBTITLE_DURATION = 0.1; // 100ms minimum

export function clampTime(value: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function roundTime(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.floor((safe % 1) * 1000);
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function formatShortTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatSrtTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe % 1) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(Math.min(ms, 999)).padStart(3, '0')}`;
}

export function formatAssTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe % 1) * 100);
  return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function parseTimeInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return roundTime(parseFloat(trimmed));
  }
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  if (parts.length === 2) {
    return roundTime(parts[0] * 60 + parts[1]);
  }
  if (parts.length === 3) {
    return roundTime(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }
  return null;
}

export function validateTimeRange(
  startTime: number,
  endTime: number,
  maxDuration?: number
): { startTime: number; endTime: number; valid: boolean } {
  const max = maxDuration && maxDuration > 0 ? maxDuration : Number.MAX_SAFE_INTEGER;
  const start = roundTime(clampTime(startTime, 0, Math.max(0, max - MIN_SUBTITLE_DURATION)));
  const end = roundTime(clampTime(Math.max(endTime, start + MIN_SUBTITLE_DURATION), start + MIN_SUBTITLE_DURATION, Math.max(max, start + MIN_SUBTITLE_DURATION)));
  return {
    startTime: start,
    endTime: end,
    valid: end > start && end - start >= MIN_SUBTITLE_DURATION - 0.001,
  };
}
