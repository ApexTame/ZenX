import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { startLocalTime } from '~/modules/local-time/localTime';

export const ModuleId = 'local-time';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'Video'],
  label: 'Local Time',
  description: 'Show the local clock time beside VOD seek and current-time labels.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startLocalTime() : undefined),
});
