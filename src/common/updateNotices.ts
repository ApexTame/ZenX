export interface SeenUpdates {
  version: string;
  moduleIds: string[];
}

export interface UpdateNoticeState {
  fixes: boolean;
  moduleIds: Set<string>;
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
