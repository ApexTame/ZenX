import type { ModuleCleanup, ModuleDefinition } from '~/common/DefineModule';
import { readModuleSetting, subscribeModuleSetting } from '~/db/database';
import type { StoredSettingValue } from '~/db/database';

export function applyModuleEffect(module: ModuleDefinition, value: StoredSettingValue): ModuleCleanup | undefined {
  if (module.control === 'EDITOR') return undefined;
  if (module.control === 'TOGGLE' && value === true) return module.effect?.() ?? undefined;
  if (module.control === 'SLIDER' && typeof value === 'number') return module.effect?.(value) ?? undefined;
  if (module.control === 'COLOR' && typeof value === 'string') return module.effect?.(value) ?? undefined;
  if (module.control === 'SELECT' && typeof value === 'string') return module.effect?.(value) ?? undefined;
  return undefined;
}

export function startModules(modules: Record<string, ModuleDefinition>): ModuleCleanup {
  const cleanups = new Map<string, ModuleCleanup>();
  const unsubscribers: ModuleCleanup[] = [];

  for (const [id, module] of Object.entries(modules)) {
    if (module.control === 'EDITOR') continue;
    if (!module.effect) continue;

    const apply = (value: StoredSettingValue): void => {
      cleanups.get(id)?.();
      cleanups.delete(id);

      try {
        const cleanup = applyModuleEffect(module, value);
        if (cleanup) cleanups.set(id, cleanup);
      } catch {
        // Leave the module disabled if the page does not allow its behavior.
      }
    };

    apply(readModuleSetting(id) ?? module.defaultValue);
    unsubscribers.push(
      subscribeModuleSetting(id, (value) => {
        apply(value);
      }),
    );
  }

  return (): void => {
    unsubscribers.forEach((unsubscribe) => unsubscribe());
    cleanups.forEach((cleanup) => cleanup());
    cleanups.clear();
  };
}
