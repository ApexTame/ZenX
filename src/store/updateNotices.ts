import { createChangeNotifier } from '~/db/idb';
import {
  readModuleSetting,
  updateModuleSetting,
  subscribeModuleSetting,
  subscribeSettingsReplaced,
  waitForModuleSettingsHydration,
} from '~/db/moduleSettings';
import { log } from '~/lib/logger';

export interface SeenUpdates {
  version: string;
  moduleIds: string[];
}

export interface UpdateNoticeState {
  fixes: boolean;
  moduleIds: Set<string>;
  hasUnread: boolean;
}

export interface UpdateNoticeSnapshot extends UpdateNoticeState {
  loaded: boolean;
}

export const SeenUpdatesSettingId = 'zenx-seen-updates';

function normalizeModuleIds(moduleIds: Iterable<string>): string[] {
  const unique = new Set<string>();
  for (const id of moduleIds) {
    if (typeof id === 'string' && id.length > 0) unique.add(id);
  }
  return [...unique].sort();
}

export function parseSeenUpdates(value: unknown): SeenUpdates | null {
  if (typeof value !== 'string') return null;

  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || !('version' in parsed) || !('moduleIds' in parsed)) return null;
    if (typeof parsed.version !== 'string' || !Array.isArray(parsed.moduleIds)) return null;
    if (!parsed.moduleIds.every((moduleId): moduleId is string => typeof moduleId === 'string')) return null;
    return {
      version: parsed.version,
      moduleIds: normalizeModuleIds(parsed.moduleIds),
    };
  } catch {
    return null;
  }
}

export function mergeSeenUpdates(
  current: SeenUpdates | null,
  incoming: SeenUpdates | null,
  currentVersion: string,
): SeenUpdates | null {
  if (!current)
    return incoming ? { version: incoming.version, moduleIds: normalizeModuleIds(incoming.moduleIds) } : null;
  if (!incoming) return { version: current.version, moduleIds: normalizeModuleIds(current.moduleIds) };

  const version =
    currentVersion && (current.version === currentVersion || incoming.version === currentVersion)
      ? currentVersion
      : incoming.version || current.version;

  return {
    version,
    moduleIds: normalizeModuleIds([...current.moduleIds, ...incoming.moduleIds]),
  };
}

export function getUpdateNoticeState(
  currentVersion: string,
  currentModuleIds: string[],
  seenUpdates: SeenUpdates | null,
): UpdateNoticeState {
  if (!seenUpdates) {
    const moduleIds = new Set(currentModuleIds);
    const fixes = currentVersion.length > 0;
    return {
      fixes,
      moduleIds,
      hasUnread: fixes || moduleIds.size > 0,
    };
  }

  const seenModules = new Set(seenUpdates.moduleIds);
  const fixes = currentVersion.length > 0 && seenUpdates.version !== currentVersion;
  const moduleIds = new Set(currentModuleIds.filter((moduleId) => !seenModules.has(moduleId)));
  return {
    fixes,
    moduleIds,
    hasUnread: fixes || moduleIds.size > 0,
  };
}

function areSeenUpdatesEqual(first: SeenUpdates | null, second: SeenUpdates | null): boolean {
  if (first === second) return true;
  if (!first || !second) return false;
  if (first.version !== second.version || first.moduleIds.length !== second.moduleIds.length) return false;
  return first.moduleIds.every((id, index) => id === second.moduleIds[index]);
}

function serializeSeenUpdates(seenUpdates: SeenUpdates, knownModuleIds: string[]): string {
  const known = knownModuleIds.length ? new Set(knownModuleIds) : null;
  const moduleIds = known ? seenUpdates.moduleIds.filter((moduleId) => known.has(moduleId)) : seenUpdates.moduleIds;
  return JSON.stringify({
    version: seenUpdates.version,
    moduleIds,
  });
}

const notifier = createChangeNotifier();

let loaded = false;
let currentVersion = '';
let currentModuleIds: string[] = [];
let seenUpdates: SeenUpdates | null = null;
let loadingPromise: Promise<void> | null = null;
let persistPromise: Promise<void> | null = null;
let pendingSeen: SeenUpdates | null = null;

let snapshot: UpdateNoticeSnapshot = {
  loaded: false,
  fixes: false,
  moduleIds: new Set<string>(),
  hasUnread: false,
};

function publishSnapshot(): void {
  const state = loaded
    ? getUpdateNoticeState(currentVersion, currentModuleIds, seenUpdates)
    : { fixes: false, moduleIds: new Set<string>(), hasUnread: false };
  snapshot = { loaded, ...state };
  notifier.notify();
}

function applyIncomingSeenUpdates(value: unknown): void {
  const incoming = parseSeenUpdates(value);
  if (!incoming) return;
  const merged = mergeSeenUpdates(seenUpdates, incoming, currentVersion);
  if (areSeenUpdatesEqual(seenUpdates, merged) && loaded) return;
  seenUpdates = merged;
  loaded = true;
  publishSnapshot();
}

function resetFromReplacedSettings(): void {
  const next = parseSeenUpdates(readModuleSetting(SeenUpdatesSettingId));
  seenUpdates = next;
  pendingSeen = null;
  loaded = true;
  publishSnapshot();
}

function schedulePersist(): Promise<void> {
  if (persistPromise) return persistPromise;

  persistPromise = (async (): Promise<void> => {
    let retried = false;
    while (pendingSeen) {
      const batch = pendingSeen;
      try {
        // Add only locally acknowledged IDs to the latest row, including after an import in another tab.
        await updateModuleSetting(
          SeenUpdatesSettingId,
          (value) => {
            const merged = mergeSeenUpdates(parseSeenUpdates(value), batch, currentVersion);
            return serializeSeenUpdates(merged ?? batch, currentModuleIds);
          },
          true,
        );
        if (pendingSeen === batch) pendingSeen = null;
        retried = false;
      } catch (error: unknown) {
        if (retried) {
          log.warn('Could not save update acknowledgments', error);
          break;
        }
        retried = true;
      }
    }
    persistPromise = null;
  })();

  return persistPromise;
}

subscribeModuleSetting(SeenUpdatesSettingId, applyIncomingSeenUpdates);
subscribeSettingsReplaced(resetFromReplacedSettings);

export function getUpdateNoticeSnapshot(): UpdateNoticeSnapshot {
  return snapshot;
}

export function subscribeUpdateNotices(listener: () => void): () => void {
  return notifier.subscribe(listener);
}

export function configureUpdateNotices(version: string, moduleIds: string[]): void {
  const normalizedIds = normalizeModuleIds(moduleIds);
  const unchanged =
    version === currentVersion &&
    normalizedIds.length === currentModuleIds.length &&
    normalizedIds.every((id, index) => id === currentModuleIds[index]);

  if (!unchanged) {
    currentVersion = version;
    currentModuleIds = normalizedIds;
    publishSnapshot();
  }

  loadUpdateNotices();
}

export function loadUpdateNotices(): Promise<void> {
  if (loaded && pendingSeen) return schedulePersist();
  loadingPromise ??= waitForModuleSettingsHydration().then(() => {
    const stored = parseSeenUpdates(readModuleSetting(SeenUpdatesSettingId));
    seenUpdates = mergeSeenUpdates(seenUpdates, stored, currentVersion);
    loaded = true;
    publishSnapshot();
  });
  return loadingPromise;
}

export async function markUpdatesSeen(fixes: boolean, moduleIds: string[]): Promise<void> {
  if (!loaded) await loadUpdateNotices();

  const current = seenUpdates ?? { version: '', moduleIds: [] };
  const next = mergeSeenUpdates(
    current,
    {
      version: fixes ? currentVersion : current.version,
      moduleIds,
    },
    currentVersion,
  );

  if (!next || areSeenUpdatesEqual(seenUpdates, next)) {
    if (pendingSeen) await schedulePersist();
    return;
  }

  pendingSeen = mergeSeenUpdates(pendingSeen, { version: fixes ? currentVersion : '', moduleIds }, currentVersion);
  seenUpdates = next;
  publishSnapshot();
  await schedulePersist();
}
