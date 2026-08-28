import type { ModuleCleanup, ModuleDefinition } from '~/common/DefineModule';
import { readModuleSetting, subscribeModuleSetting, subscribeModuleSettingPreview } from '~/db/moduleSettings';
import type { StoredSettingValue } from '~/db/moduleSettings';
import { log } from '~/common/logger';

export function applyModuleEffect(module: ModuleDefinition, value: StoredSettingValue): ModuleCleanup | undefined {
  if (module.control === 'EDITOR') return undefined;
  if (module.control === 'TOGGLE' && typeof value === 'boolean') return module.effect?.(value) ?? undefined;
  if (module.control === 'SLIDER' && typeof value === 'number') return module.effect?.(value) ?? undefined;
  if (module.control === 'COLOR' && typeof value === 'string') return module.effect?.(value) ?? undefined;
  if (module.control === 'SELECT' && typeof value === 'string') return module.effect?.(value) ?? undefined;
  if (module.control === 'TEXT' && typeof value === 'string') return module.effect?.(value) ?? undefined;
  return undefined;
}

export function startModules(modules: Record<string, ModuleDefinition>): ModuleCleanup {
  const cleanups = new Map<string, ModuleCleanup>();
  const unsubscribers: ModuleCleanup[] = [];
  let startedCount = 0;

  for (const [id, module] of Object.entries(modules)) {
    if (module.control === 'EDITOR') continue;
    if (!module.effect) continue;
    startedCount += 1;

    const apply = (value: StoredSettingValue): void => {
      cleanups.get(id)?.();
      cleanups.delete(id);

      try {
        const cleanup = applyModuleEffect(module, value);
        if (cleanup) cleanups.set(id, cleanup);
      } catch (error: unknown) {
        log.warn(`Module effect failed: ${id}`, error);
      }
    };
    const preview = (value: StoredSettingValue): void => {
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

    apply(readModuleSetting(id) ?? module.defaultValue);
    unsubscribers.push(
      subscribeModuleSetting(id, (value) => {
        apply(value);
      }),
      subscribeModuleSettingPreview(id, preview),
    );
  }

  log.debug(`Started ${startedCount} setting modules (site/kick)`);

  return (): void => {
    unsubscribers.forEach((unsubscribe) => unsubscribe());
    cleanups.forEach((cleanup) => cleanup());
    cleanups.clear();
  };
}
