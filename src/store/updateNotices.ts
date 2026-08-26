import { parseSeenUpdates, SeenUpdatesSettingId } from '~/common/updateNotices';
import type { SeenUpdates } from '~/common/updateNotices';
import {
  readModuleSetting,
  setModuleSetting,
  subscribeModuleSetting,
  waitForModuleSettingsHydration,
} from '~/db/moduleSettings';

interface UpdateNoticeSnapshot {
  loaded: boolean;
  currentVersion: string;
  currentModuleIds: string[];
  seenUpdates: SeenUpdates | null;
}

const listeners = new Set<() => void>();
let snapshot: UpdateNoticeSnapshot = {
  loaded: false,
  currentVersion: '',
  currentModuleIds: [],
  seenUpdates: null,
};
let loading: Promise<void> | null = null;

function notifyListeners(): void {
  listeners.forEach((listener) => listener());
}

export function getUpdateNoticeSnapshot(): UpdateNoticeSnapshot {
  return snapshot;
}

export function subscribeUpdateNotices(listener: () => void): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

export function configureUpdateNotices(version: string, moduleIds: string[]): void {
  snapshot = {
    ...snapshot,
    currentVersion: version,
    currentModuleIds: [...moduleIds].sort(),
  };
}

function applySeenUpdates(value: unknown): void {
  const seenUpdates = parseSeenUpdates(value);
  if (!seenUpdates) return;
  snapshot = { ...snapshot, loaded: true, seenUpdates };
  notifyListeners();
}

subscribeModuleSetting(SeenUpdatesSettingId, applySeenUpdates);

export function loadUpdateNotices(): Promise<void> {
  loading ??= waitForModuleSettingsHydration().then(() => {
    const storedValue = readModuleSetting(SeenUpdatesSettingId);
    const seenUpdates = parseSeenUpdates(storedValue);
    snapshot = { ...snapshot, loaded: true, seenUpdates };
    notifyListeners();
  });
  return loading;
}

export async function markUpdatesSeen(fixes: boolean, moduleIds: string[]): Promise<void> {
  const seenUpdates = snapshot.seenUpdates ?? { version: '', moduleIds: [] };

  const nextModules = new Set([...seenUpdates.moduleIds, ...moduleIds]);
  const nextSeenUpdates = {
    version: fixes ? snapshot.currentVersion : seenUpdates.version,
    moduleIds: [...nextModules].sort(),
  };
  snapshot = { ...snapshot, seenUpdates: nextSeenUpdates };
  notifyListeners();
  await setModuleSetting(SeenUpdatesSettingId, JSON.stringify(nextSeenUpdates));
}
