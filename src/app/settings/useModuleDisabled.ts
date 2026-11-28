import { useModuleSetting } from '~/composables/useModuleSetting';
import type { SettingsModule } from '~/app/settings/settings';
import type { ModuleDefinition } from '~/modules/moduleDefinition';

export function useModuleDisabled(module: SettingsModule, definitions: Record<string, ModuleDefinition>): boolean {
  const condition = module.disabledIf;
  const selfStored = useModuleSetting(condition ? module.id : undefined);
  const targetStored = useModuleSetting(condition?.setting);
  if (!condition) return false;

  const targetDefinition = definitions[condition.setting];
  const targetValue = targetStored ?? targetDefinition?.defaultValue;
  if (targetValue !== condition.equals) return false;

  // Never deadlock mutually exclusive toggles if both were already enabled in saved storage.
  const selfValue = selfStored ?? module.defaultValue;
  const isMutualConflict =
    targetDefinition?.disabledIf?.setting === module.id && targetDefinition.disabledIf.equals === selfValue;
  return !isMutualConflict;
}
