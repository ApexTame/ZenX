import { useModuleSetting } from '~/composables/useModuleSetting';
import type { ModuleDefinition } from '~/modules/moduleDefinition';

export function useModuleDisabled(module: ModuleDefinition, definitions: Record<string, ModuleDefinition>): boolean {
  const condition = module.disabledIf;
  const stored = useModuleSetting(condition?.setting);
  return condition ? (stored ?? definitions[condition.setting]?.defaultValue) === condition.equals : false;
}
