const timestampFormatters = new Map<TimestampFormat, Intl.DateTimeFormat>();
const formattedTimestampCache = new Map<string, string>();
const MaxFormattedTimestampCache = 512;

export function formatChatTimestamp(value: string, format: TimestampFormat, replayStartedAt?: number): string {
  const cacheKey = replayStartedAt !== undefined ? `${value}|${replayStartedAt}` : `${value}|${format}`;
  const cached = formattedTimestampCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return '';

  let formatted: string;
  if (replayStartedAt !== undefined) {
    const elapsed = Math.max(0, Math.floor((timestamp - replayStartedAt) / 1_000));
    const hours = Math.floor(elapsed / 3_600);
    const minutes = Math.floor((elapsed % 3_600) / 60);
    const seconds = elapsed % 60;
    const clock = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    formatted = hours ? `${hours}:${clock}` : clock;
  } else {
    let formatter = timestampFormatters.get(format);
    if (!formatter) {
      formatter = new Intl.DateTimeFormat([], {
        hour: 'numeric',
        minute: '2-digit',
        hour12: format === 'system' ? undefined : format === '12-hour',
      });
      timestampFormatters.set(format, formatter);
    }
    formatted = formatter.format(timestamp);
  }

  formattedTimestampCache.set(cacheKey, formatted);
  if (formattedTimestampCache.size > MaxFormattedTimestampCache) {
    formattedTimestampCache.delete(formattedTimestampCache.keys().next().value!);
  }
  return formatted;
}

export type TimestampFormat = 'system' | '12-hour' | '24-hour';

export interface TimestampSettings {
  enabled: boolean;
  format: TimestampFormat;
}

type TimestampListener = () => void;

const timestampListeners = new Set<TimestampListener>();

let timestampObserver: MutationObserver | null = null;

let enabledSnapshot: boolean | null = null;

function readTimestampVisibility(): boolean {
  if (typeof document === 'undefined') return true;
  const display = getComputedStyle(document.documentElement).getPropertyValue('--chatroom-timestamps-display').trim();
  return display !== 'none';
}

function synchronizeTimestampVisibility(): void {
  const enabled = readTimestampVisibility();
  if (enabled === enabledSnapshot) return;
  enabledSnapshot = enabled;
  timestampListeners.forEach((listener) => listener());
}

export function normalizeTimestampFormat(value: unknown): TimestampFormat {
  return value === '12-hour' || value === '24-hour' ? value : 'system';
}

export function getTimestampVisibility(): boolean {
  enabledSnapshot ??= readTimestampVisibility();
  return enabledSnapshot;
}

export function subscribeTimestampVisibility(listener: TimestampListener): () => void {
  timestampListeners.add(listener);

  if (!timestampObserver) {
    enabledSnapshot = readTimestampVisibility();
    timestampObserver = new MutationObserver(synchronizeTimestampVisibility);
    timestampObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
  }

  return (): void => {
    timestampListeners.delete(listener);
    if (timestampListeners.size) return;
    timestampObserver?.disconnect();
    timestampObserver = null;
  };
}
