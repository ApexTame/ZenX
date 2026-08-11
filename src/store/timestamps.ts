export type TimestampFormat = 'system' | '12-hour' | '24-hour';

export interface TimestampSettings {
  enabled: boolean;
  format: TimestampFormat;
}

type TimestampListener = () => void;

const timestampListeners = new Set<TimestampListener>();
let timestampObserver: MutationObserver | null = null;
let enabledSnapshot = typeof document === 'undefined' ? true : readTimestampVisibility();

function readTimestampVisibility(): boolean {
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
