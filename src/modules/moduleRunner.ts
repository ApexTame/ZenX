import type { ModuleCleanup, ModuleDefinition } from '~/modules/moduleDefinition';
import { readModuleSetting, subscribeModuleSetting, subscribeModuleSettingPreview } from '~/db/moduleSettings';
import type { StoredSettingValue } from '~/db/moduleSettings';
import { log } from '~/lib/logger';

export function applyModuleEffect(module: ModuleDefinition, value: StoredSettingValue): ModuleCleanup | undefined {
  if (module.control === 'EDITOR') return undefined;
  if (module.control === 'TOGGLE' && typeof value === 'boolean') return module.effect?.(value) ?? undefined;
  if (module.control === 'SLIDER' && typeof value === 'number') return module.effect?.(value) ?? undefined;
  if (
    (module.control === 'COLOR' || module.control === 'SELECT' || module.control === 'TEXT') &&
    typeof value === 'string'
  ) {
    return module.effect?.(value) ?? undefined;
  }
  return undefined;
}

export function startModules(modules: Record<string, ModuleDefinition>): ModuleCleanup {
  const cleanups = new Map<string, ModuleCleanup>();
  const unsubscribers: ModuleCleanup[] = [];
  let startedCount = 0;
  let stopped = false;

  const getInitialValue = (module: ModuleDefinition, value: StoredSettingValue | undefined): StoredSettingValue => {
    if (module.control === 'EDITOR' || value === undefined) return module.defaultValue;
    if (module.control === 'TOGGLE') return typeof value === 'boolean' ? value : module.defaultValue;
    if (module.control === 'SLIDER') return typeof value === 'number' ? value : module.defaultValue;
    return typeof value === 'string' ? value : module.defaultValue;
  };

  const stopModule = (id: string): void => {
    const cleanup = cleanups.get(id);
    cleanups.delete(id);
    try {
      cleanup?.();
    } catch (error: unknown) {
      log.warn(`Module cleanup failed: ${id}`, error);
    }
  };

  for (const [id, module] of Object.entries(modules)) {
    if (module.control === 'EDITOR') continue;
    if (!module.effect) continue;
    startedCount += 1;

    const apply = (value: StoredSettingValue | undefined): void => {
      if (stopped) return;
      stopModule(id);

      try {
        const cleanup = applyModuleEffect(module, getInitialValue(module, value));
        if (cleanup) cleanups.set(id, cleanup);
      } catch (error: unknown) {
        log.warn(`Module effect failed: ${id}`, error);
      }
    };
    const preview = (value: StoredSettingValue): void => {
      if (stopped) return;
      if (module.control !== 'COLOR') {
        apply(value);
        return;
      }

      try {
        applyModuleEffect(module, value);
      } catch (error: unknown) {
        log.warn(`Module preview failed: ${id}`, error);
      }
    };

    apply(getInitialValue(module, readModuleSetting(id)));
    unsubscribers.push(subscribeModuleSetting(id, apply), subscribeModuleSettingPreview(id, preview));
  }

  log.debug(`Started ${startedCount} setting modules (site/kick)`);

  return (): void => {
    if (stopped) return;
    stopped = true;
    unsubscribers.forEach((unsubscribe) => unsubscribe());
    for (const id of cleanups.keys()) stopModule(id);
  };
}
