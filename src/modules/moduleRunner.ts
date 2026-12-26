import { normalizeSliderValue } from '~/app/settings/components/inputs/sliderValue';
import type { ModuleCleanup, ModuleDefinition } from '~/modules/moduleDefinition';
import { readModuleSetting, subscribeModuleSetting, subscribeModuleSettingPreview } from '~/db/moduleSettings';
import type { SettingValue } from '~/common/settings';
import { log } from '~/lib/logger';

export function applyModuleEffect(module: ModuleDefinition, value: SettingValue): ModuleCleanup | undefined {
  if (module.control === 'TOGGLE' && typeof value === 'boolean') return module.effect?.(value) ?? undefined;
  if (module.control === 'SLIDER' && typeof value === 'number') {
    const { min, max, step } = module.options;
    return (
      module.effect?.(normalizeSliderValue(Number.isFinite(value) ? value : module.defaultValue, min, max, step)) ??
      undefined
    );
  }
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
  const entries = Object.entries(modules);
  const order = new Map(entries.map(([id], index) => [id, index]));
  let startedCount = 0;
  let stopped = false;

  const getInitialValue = (module: ModuleDefinition, value: SettingValue | undefined): SettingValue => {
    if (module.control === 'EDITOR' || value === undefined) return module.defaultValue;
    if (module.control === 'TOGGLE') return typeof value === 'boolean' ? value : module.defaultValue;
    if (module.control === 'SLIDER') return typeof value === 'number' ? value : module.defaultValue;
    return typeof value === 'string' ? value : module.defaultValue;
  };

  const isDisabledByCondition = (id: string, module: ModuleDefinition, selfValue: SettingValue): boolean => {
    const condition = module.disabledIf;
    if (!condition) return false;
    const target = modules[condition.setting];
    if (!target) return false;

    const targetValue = getInitialValue(target, readModuleSetting(condition.setting));
    if (targetValue !== condition.equals) return false;

    // If two mutually exclusive toggles were both enabled in legacy storage, keep the earlier-registered one active.
    const isMutual = target.disabledIf?.setting === id && target.disabledIf.equals === selfValue;
    if (isMutual && (order.get(id) ?? 0) < (order.get(condition.setting) ?? 0)) return false;
    return true;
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

  for (const [id, module] of entries) {
    if (module.control === 'EDITOR') continue;
    if (!module.effect) continue;
    startedCount += 1;

    let lastApplied: SettingValue = module.defaultValue;

    const apply = (value: SettingValue | undefined, skipIfUnchanged = false): void => {
      if (stopped) return;

      const resolved = getInitialValue(module, value);
      const effective = module.control === 'TOGGLE' && isDisabledByCondition(id, module, resolved) ? false : resolved;
      if (skipIfUnchanged && Object.is(lastApplied, effective)) return;

      stopModule(id);
      lastApplied = effective;

      try {
        const cleanup = applyModuleEffect(module, effective);
        if (cleanup) cleanups.set(id, cleanup);
      } catch (error: unknown) {
        log.warn(`Module effect failed: ${id}`, error);
      }
    };
    const previewColor = (value: SettingValue): void => {
      if (stopped) return;

      try {
        applyModuleEffect(module, value);
      } catch (error: unknown) {
        log.warn(`Module preview failed: ${id}`, error);
      }
    };

    apply(getInitialValue(module, readModuleSetting(id)));
    unsubscribers.push(subscribeModuleSetting(id, apply));
    if (module.control === 'SLIDER') unsubscribers.push(subscribeModuleSettingPreview(id, apply));
    if (module.control === 'COLOR') unsubscribers.push(subscribeModuleSettingPreview(id, previewColor));
    if (module.control === 'TOGGLE' && module.disabledIf) {
      const dependency = module.disabledIf.setting;
      unsubscribers.push(subscribeModuleSetting(dependency, () => apply(readModuleSetting(id), true)));
    }
  }

  log.debug(`Started ${startedCount} setting modules (site/kick)`);

  return (): void => {
    if (stopped) return;
    stopped = true;
    unsubscribers.forEach((unsubscribe) => unsubscribe());
    for (const id of cleanups.keys()) stopModule(id);
  };
}
