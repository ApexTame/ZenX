import { asRecord } from '~/common/objects';
import { readExtensionSetting, writeExtensionSetting } from '~/db/extensionData';
import type { AdBlockReport } from '~/lib/Kick/playerWorkerBridge';
import {
  AdBlockerRulesetId,
  AdBlockerSettingId,
  AdBlockerStatsStorageKey,
  parseAdBlockerStats,
  type AdBlockerStats,
} from './adBlockerConfig';

interface StoredStats extends AdBlockerStats {
  version: 1;
  recentSegments: string[];
}

const legacyStatsKey = '__ad-blocker-stats';
const fingerprintLimit = 4096;
const state = { enabled: false, revision: 0, migratedRules: false };
const queues = { rules: Promise.resolve(), stats: Promise.resolve() };
let savedStats: StoredStats | null = null;
let loadingStats: Promise<StoredStats> | null = null;

function deadline<Result>(operation: Promise<Result>, message: string): Promise<Result> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), 6_000);
    operation.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

function serialize<Result>(queue: keyof typeof queues, operation: () => Promise<Result>): Promise<Result> {
  const result = queues[queue].then(operation);
  queues[queue] = result.then(
    () => undefined,
    () => undefined,
  );
  return deadline(result, `AdBlocker ${queue === 'stats' ? 'stats' : 'settings'} did not respond. Try again.`);
}

async function applyRules(): Promise<boolean> {
  if (!state.migratedRules) {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: Array.from({ length: 8 }, (_, index) => 31001 + index),
    });
    state.migratedRules = true;
  }

  for (;;) {
    const enabled = state.enabled;
    const rulesets = await deadline(
      chrome.declarativeNetRequest.getEnabledRulesets(),
      'AdBlocker rules could not be read. Try again.',
    );
    if (rulesets.includes(AdBlockerRulesetId) !== enabled) {
      await chrome.declarativeNetRequest.updateEnabledRulesets({
        enableRulesetIds: enabled ? [AdBlockerRulesetId] : [],
        disableRulesetIds: enabled ? [] : [AdBlockerRulesetId],
      });
    }
    if (enabled === state.enabled) return enabled;
  }
}

export function synchronizeAdBlocker(): Promise<boolean> {
  const revision = state.revision;
  return serialize('rules', async () => {
    const saved = await deadline(
      readExtensionSetting(AdBlockerSettingId),
      'AdBlocker settings could not be loaded. Try again.',
    );
    if (revision === state.revision) state.enabled = saved === true;
    return applyRules();
  });
}

export function initializeAdBlocker(): Promise<boolean> {
  return synchronizeAdBlocker();
}

export function setAdBlockerEnabled(enabled: boolean): Promise<boolean> {
  const revision = ++state.revision;
  state.enabled = enabled;
  return serialize('rules', async () => {
    if (revision !== state.revision) return state.enabled;
    try {
      // Turning blocking off must not wait for a preference write.
      if (!enabled) await applyRules();
      await writeExtensionSetting(AdBlockerSettingId, enabled);
      return await applyRules();
    } catch (error: unknown) {
      if (revision === state.revision) {
        try {
          const active = await deadline(
            chrome.declarativeNetRequest.getEnabledRulesets(),
            'AdBlocker rules could not be read. Try again.',
          );
          if (revision === state.revision) {
            state.enabled = active.includes(AdBlockerRulesetId);
            await writeExtensionSetting(AdBlockerSettingId, state.enabled);
          }
        } catch {
          // Preserve the original failure when the browser cannot confirm its state.
        }
      }
      throw error;
    }
  });
}

function parseStoredStats(value: unknown, legacy = false): StoredStats {
  const record = asRecord(value);
  const totals = parseAdBlockerStats(value);
  if (
    !record ||
    !totals ||
    (!legacy && record.version !== 1) ||
    totals.seconds > Number.MAX_SAFE_INTEGER ||
    !Array.isArray(record.recentSegments) ||
    record.recentSegments.length > fingerprintLimit ||
    !record.recentSegments.every((id: unknown) => typeof id === 'string' && /^[a-f\d]{64}$/u.test(id))
  ) {
    throw new Error('Saved ad stats could not be read. Your existing totals have not been changed.');
  }
  return { version: 1, ...totals, recentSegments: [...new Set(record.recentSegments as string[])] };
}

async function readStoredStats(): Promise<StoredStats> {
  if (!chrome.storage?.local) throw new Error('Ad stats storage is unavailable. Reload ZenX and try again.');
  const stored = await deadline(
    chrome.storage.local.get(AdBlockerStatsStorageKey),
    'Ad stats storage did not respond. Try again.',
  );
  if (stored[AdBlockerStatsStorageKey] !== undefined) {
    savedStats = parseStoredStats(stored[AdBlockerStatsStorageKey]);
    return savedStats;
  }

  const legacy = await deadline(
    readExtensionSetting(legacyStatsKey),
    'Your previous ad stats could not be loaded. Try again.',
  );
  const initial: StoredStats =
    legacy === undefined
      ? { version: 1, segments: 0, seconds: 0, recentSegments: [] }
      : parseStoredStats(typeof legacy === 'string' ? JSON.parse(legacy) : legacy, true);
  // Verified legacy totals remain readable if the first storage write is delayed.
  savedStats = initial;
  await chrome.storage.local.set({ [AdBlockerStatsStorageKey]: initial });
  return initial;
}

function loadStats(): Promise<StoredStats> {
  if (loadingStats) return loadingStats;
  if (savedStats) return Promise.resolve(savedStats);
  const loading = readStoredStats();
  loadingStats = loading;
  void loading.then(
    () => {
      loadingStats = null;
    },
    () => {
      loadingStats = null;
    },
  );
  return loading;
}

function parseSegments(value: unknown): AdBlockReport['segments'] {
  const report = asRecord(value);
  if (report?.adBlock !== 'stitched-segments' || !Array.isArray(report.segments) || report.segments.length > 1024) {
    throw new Error('The ad report was not valid.');
  }
  return report.segments.map((value: unknown) => {
    const segment = asRecord(value);
    if (
      typeof segment?.id !== 'string' ||
      !segment.id ||
      segment.id.length > 8192 ||
      typeof segment.duration !== 'number' ||
      !Number.isFinite(segment.duration) ||
      segment.duration <= 0 ||
      segment.duration > 600
    ) {
      throw new Error('The ad report contained an invalid segment.');
    }
    return { id: segment.id, duration: segment.duration };
  });
}

async function fingerprint(id: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function updateAdBlockerStats(message: Record<string, unknown>): Promise<AdBlockerStats> {
  if (message.type === 'ad-stats-read') {
    // A pending native save must not prevent the editor from showing known totals.
    return deadline(
      savedStats ? Promise.resolve(savedStats) : loadStats(),
      'Ad stats storage did not respond. Try again.',
    ).then(({ segments, seconds }) => ({ segments, seconds }));
  }
  if (message.type !== 'ad-stats-record') return Promise.reject(new Error('Unknown ad stats request.'));
  const enabled = state.enabled;
  const revision = state.revision;
  return serialize('stats', async () => {
    const stats = await loadStats();
    if (!enabled || !state.enabled || revision !== state.revision) {
      return { segments: stats.segments, seconds: stats.seconds };
    }

    const segments = await Promise.all(
      parseSegments(message.report).map(async ({ id, duration }) => ({
        id: await fingerprint(id),
        duration,
      })),
    );
    const recent = new Set(stats.recentSegments);
    const next = { ...stats };
    for (const segment of segments) {
      if (recent.has(segment.id)) continue;
      recent.add(segment.id);
      next.segments += 1;
      next.seconds += segment.duration;
    }
    if (!Number.isSafeInteger(next.segments) || next.seconds > Number.MAX_SAFE_INTEGER) {
      throw new Error('Ad stats have reached their storage limit. Existing totals have not been changed.');
    }
    if (state.enabled && revision === state.revision && next.segments !== stats.segments) {
      next.recentSegments = [...recent].slice(-fingerprintLimit);
      await chrome.storage.local.set({ [AdBlockerStatsStorageKey]: next });
      savedStats = next;
      return { segments: next.segments, seconds: next.seconds };
    }
    return { segments: stats.segments, seconds: stats.seconds };
  });
}
