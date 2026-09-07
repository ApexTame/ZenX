import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startAutoLeaveRaids } from '~/modules/auto-leave-raids/autoLeaveRaids';

export const ModuleId = 'auto-leave-raids';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'Raids'],
  label: 'Auto Leave Raids',
  description: 'Automatically leaves incoming raids.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startAutoLeaveRaids() : undefined),
});
