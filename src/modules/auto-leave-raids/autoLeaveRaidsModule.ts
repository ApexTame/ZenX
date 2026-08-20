import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { startAutoLeaveRaids } from '~/modules/auto-leave-raids/autoLeaveRaids';

export const ModuleId = 'auto-leave-raids';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'Raids'],
  label: 'Auto Leave Raids',
  description: 'Reject incoming raids automatically before Kick redirects you.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startAutoLeaveRaids() : undefined),
});
