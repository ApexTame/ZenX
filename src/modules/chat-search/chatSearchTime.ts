export type SearchTimeMode = 'vod' | 'local';

export function formatSearchTime(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds));
  return `${Math.floor(value / 3600)}:${String(Math.floor(value / 60) % 60).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

export function formatLocalSearchTime(timestamp: number): string {
  const date = new Date(timestamp);
  return new Date(timestamp - date.getTimezoneOffset() * 60_000).toISOString().slice(11, 19);
}

export function parseSearchTime(value: string, mode: SearchTimeMode, offset: number, after = 0): number | null {
  const text = value.trim();
  if (!text) return null;
  if (mode === 'local') {
    if (!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(text)) return NaN;
    const earliest = Math.floor((offset + Math.max(0, after) * 1_000) / 1_000) * 1_000;
    const date = new Date(earliest);
    const [hours = 0, minutes = 0, seconds = 0] = text.split(':').map(Number);
    date.setHours(hours, minutes, seconds, 0);
    if (date.getTime() < earliest) date.setDate(date.getDate() + 1);
    if (
      !Number.isFinite(date.getTime()) ||
      formatLocalSearchTime(date.getTime()) !== (text.length === 5 ? `${text}:00` : text)
    )
      return NaN;
    return Math.max(0, (date.getTime() - offset) / 1_000);
  }
  if (!/^\d+(?::[0-5]?\d){0,2}$/.test(text)) return NaN;
  return text.split(':').reduce((seconds, part) => seconds * 60 + Number(part), 0);
}

export function getSearchRangeError(from: number, to: number, duration: number, mode: SearchTimeMode): string | null {
  if (!Number.isFinite(from) || !Number.isFinite(to))
    return mode === 'vod' ? 'Use hh:mm:ss, mm:ss, or seconds.' : 'Choose a valid local time.';
  if (from < 0 || from > duration || to < 0 || to > duration) return 'Choose times within this VOD.';
  if (to <= from) return 'To must be later than From.';
  return null;
}
