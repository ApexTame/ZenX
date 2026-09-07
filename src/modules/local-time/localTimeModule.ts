import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startLocalTime } from '~/modules/local-time/localTime';

export const ModuleId = 'local-time';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'VODs'],
  label: 'Local Time',
  description: 'Shows your local time on VOD player labels.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startLocalTime() : undefined),
});
