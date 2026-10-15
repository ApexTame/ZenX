import { asRecord } from '~/common/objects';
import { AdBlockerStatsStorageKey, parseAdBlockerStats } from '~/modules/ad-blocker/adBlockerConfig';
import type { AdBlockerStats } from '~/modules/ad-blocker/adBlockerConfig';

let cachedAdStats: AdBlockerStats | null = null;

function synchronizeSetting(message: Record<string, unknown>): void {
  if (message.type === 'ad-stats-sync') {
    const stats = parseAdBlockerStats(message.stats);
    if (stats) cachedAdStats = stats;
  }
  window.postMessage(message, location.origin);
}

async function readAdStats(message: Record<string, unknown>): Promise<unknown> {
  if (cachedAdStats) return { stats: cachedAdStats };
  try {
    const stored = await chrome.storage.local.get(AdBlockerStatsStorageKey);
    const stats = parseAdBlockerStats(stored[AdBlockerStatsStorageKey]);
    if (stats || cachedAdStats) return { stats: cachedAdStats ?? stats };
    // Older installations still need the background's one-time migration.
    return await sendBackground(message);
  } catch (error) {
    if (cachedAdStats) return { stats: cachedAdStats };
    throw error;
  }
}

chrome.storage.onChanged.addListener((changes, area): void => {
  if (area !== 'local') return;
  const stats = parseAdBlockerStats(changes[AdBlockerStatsStorageKey]?.newValue);
  if (stats) synchronizeSetting({ type: 'ad-stats-sync', stats });
});

// Remember saved totals before the editor is opened, including on long-lived tabs.
void readAdStats({ type: 'ad-stats-read' }).then(
  (result) => synchronizeSetting({ type: 'ad-stats-sync', ...asRecord(result) }),
  () => undefined,
);

window.addEventListener('message', (event: MessageEvent<unknown>): void => {
  if (event.source !== window || event.origin !== location.origin) return;

  const message = asRecord(event.data);
  if (!message) return;

  switch (message.type) {
    case 'ad-stats-record':
      void sendBackground(message).catch(() => undefined);
      break;
    case 'ad-stats-read':
    case 'settings-replace':
      void (message.type === 'ad-stats-read' ? readAdStats(message) : sendBackground(message)).then(
        (result: unknown) =>
          synchronizeSetting({
            type: message.type === 'ad-stats-read' ? 'ad-stats-sync' : 'settings-replaced',
            requestId: message.requestId,
            ...(asRecord(result) ?? { error: 'ZenX received no response. Try again.' }),
          }),
        () =>
          synchronizeSetting({
            type: message.type === 'ad-stats-read' ? 'ad-stats-sync' : 'settings-replaced',
            requestId: message.requestId,
            error: 'ZenX could not reach its background process. Reload the extension and try again.',
          }),
      );
      break;
    case 'settings-read':
      void hydrateSettings(message);
      break;
    case 'settings-update':
      void sendBackground(message).catch(() => undefined);
      break;
  }
});

async function sendBackground(message: Record<string, unknown>): Promise<unknown> {
  if (!chrome.runtime.id) throw new Error('Extension context is unavailable.');
  return chrome.runtime.sendMessage(message);
}

chrome.runtime.onMessage.addListener((message: unknown): false => {
  const record = asRecord(message);
  if (!record) return false;
  switch (record.type) {
    case 'ad-stats-sync':
    case 'settings-sync':
    case 'settings-replaced':
      synchronizeSetting(record);
      break;
  }
  return false;
});

async function hydrateSettings(message: Record<string, unknown>): Promise<void> {
  try {
    const result = await sendBackground(message);
    const records = asRecord(result);
    if (!records) return;
    synchronizeSetting({ type: 'settings-loaded', ...records });
  } catch {
    // Keep the site's saved preferences if the background process is unavailable.
  } finally {
    window.postMessage({ type: 'settings-hydrated' }, location.origin);
  }
}

export function hydratePage(): void {
  synchronizeSetting({ type: 'settings-read-request' });
}
