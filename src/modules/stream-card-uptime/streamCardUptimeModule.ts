import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountStreamCardUptime } from '~/modules/stream-card-uptime/mountStreamCardUptime';

export const ModuleId = 'stream-card-uptime';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Layout, 'Browse'],
  label: 'Show Stream Uptime',
  description: 'Shows Uptime on Stream Preview Cards',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountStreamCardUptime() : undefined),
});
