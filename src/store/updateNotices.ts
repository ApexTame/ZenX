import { getSeenUpdates, saveSeenUpdates } from '~/db/database';
import type { SeenUpdates } from '~/common/updateNotices';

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

export function loadUpdateNotices(): Promise<void> {
  loading ??= getSeenUpdates().then((seenUpdates) => {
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
  await saveSeenUpdates(nextSeenUpdates.version, nextSeenUpdates.moduleIds);
}
