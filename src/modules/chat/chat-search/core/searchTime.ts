import type { SearchTimeMode } from '~/modules/chat/chat-search/core/searchTypes';

const SecondsPerHour = 3_600;
const SecondsPerMinute = 60;
const MsPerMinute = 60_000;
const LocalTimePattern = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const VodTimePattern = /^\d+(?::[0-5]?\d){0,2}$/;

export function createSearchClock(origin: number, segments: readonly { seconds: number; offsetMs: number }[]) {
  return {
    origin,
    timestamp(seconds: number): number {
      const correction = segments.findLast((segment) => segment.seconds <= seconds)?.offsetMs ?? 0;
      return Math.max(origin, Math.round(origin + seconds * 1_000 + correction));
    },
    seconds(timestamp: number): number {
      const elapsed = timestamp - origin;
      for (let index = segments.length - 1; index >= 0; index -= 1) {
        const segment = segments[index];
        const position = (elapsed - segment.offsetMs) / 1_000;
        if (position >= segment.seconds) {
          // A message in a recording gap first becomes due at the next segment.
          return Math.min(position, segments[index + 1]?.seconds ?? Infinity);
        }
      }
      return segments.length ? 0 : elapsed / 1_000;
    },
  };
}

export type SearchClock = ReturnType<typeof createSearchClock>;

export function formatSearchTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / SecondsPerHour);
  const minutes = String(Math.floor(total / SecondsPerMinute) % SecondsPerMinute).padStart(2, '0');
  const secs = String(total % SecondsPerMinute).padStart(2, '0');
  return `${hours}:${minutes}:${secs}`;
}

export function formatCompactSearchTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / SecondsPerHour);
  const minutes = Math.floor(total / SecondsPerMinute) % SecondsPerMinute;
  const secs = String(total % SecondsPerMinute).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${secs}` : `${minutes}:${secs}`;
}

export function formatLocalSearchTime(timestamp: number): string {
  const date = new Date(timestamp);
  return new Date(timestamp - date.getTimezoneOffset() * MsPerMinute).toISOString().slice(11, 19);
}

export function parseSearchTime(
  value: string,
  mode: SearchTimeMode,
  clock: SearchClock,
  after?: number,
): number | null {
  const text = value.trim();
  if (!text) return null;

  if (mode === 'local') {
    if (!LocalTimePattern.test(text)) return NaN;
    const earliest = Math.floor(clock.timestamp(after ?? 0) / 1_000) * 1_000;
    const date = new Date(earliest);
    const [hours = 0, minutes = 0, seconds = 0] = text.split(':').map(Number);
    date.setHours(hours, minutes, seconds, 0);
    const normalized = text.length === 5 ? `${text}:00` : text;
    // setHours picks the first occurrence of a repeated local hour. Try the second before rolling to tomorrow.
    if (date.getTime() < earliest || (after !== undefined && date.getTime() === earliest)) {
      const tomorrow = new Date(date);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const overlap = (tomorrow.getTimezoneOffset() - date.getTimezoneOffset()) * MsPerMinute;
      const later = date.getTime() + overlap;
      if (overlap > 0 && later >= earliest && formatLocalSearchTime(later) === normalized) date.setTime(later);
      else if (date.getTime() < earliest) date.setTime(tomorrow.getTime());
    }

    if (!Number.isFinite(date.getTime()) || formatLocalSearchTime(date.getTime()) !== normalized) return NaN;
    return Math.max(0, clock.seconds(date.getTime()));
  }

  if (!VodTimePattern.test(text)) return NaN;
  return text.split(':').reduce((seconds, part) => seconds * SecondsPerMinute + Number(part), 0);
}

export function getSearchRangeError(from: number, to: number, duration: number, mode: SearchTimeMode): string | null {
  if (!Number.isFinite(from) || !Number.isFinite(to)) {
    return mode === 'vod' ? 'Use hh:mm:ss, mm:ss, or seconds.' : 'Choose a valid local time.';
  }
  if (from < 0 || from > duration || to < 0 || to > duration) return 'Choose times within this VOD.';
  if (to <= from) return 'To must be later than From.';
  return null;
}
