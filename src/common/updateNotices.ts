export interface SeenUpdates {
  version: string;
  moduleIds: string[];
}

export interface UpdateNoticeState {
  fixes: boolean;
  moduleIds: Set<string>;
}

export const SeenUpdatesSettingId = 'zenx-seen-updates';

export function parseSeenUpdates(value: unknown): SeenUpdates | null {
  if (typeof value !== 'string') return null;

  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || !('version' in parsed) || !('moduleIds' in parsed)) return null;
    if (typeof parsed.version !== 'string' || !Array.isArray(parsed.moduleIds)) return null;
    if (!parsed.moduleIds.every((moduleId): moduleId is string => typeof moduleId === 'string')) return null;
    return { version: parsed.version, moduleIds: parsed.moduleIds };
  } catch {
    return null;
  }
}

export function getUpdateNoticeState(
  currentVersion: string,
  currentModuleIds: string[],
  seenUpdates: SeenUpdates | null,
): UpdateNoticeState {
  if (!seenUpdates) {
    return {
      fixes: currentVersion.length > 0,
      moduleIds: new Set(currentModuleIds),
    };
  }

  const seenModules = new Set(seenUpdates.moduleIds);
  return {
    fixes: seenUpdates.version !== currentVersion,
    moduleIds: new Set(currentModuleIds.filter((moduleId) => !seenModules.has(moduleId))),
  };
}
