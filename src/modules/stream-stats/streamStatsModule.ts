import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountStreamStats } from '~/modules/stream-stats/mountStreamStats';

export const ModuleId = 'stream-stats';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'Player'],
  label: 'Stream Stats',
  description: 'View current stream quality, FPS, bitrate, and more.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountStreamStats() : undefined),
});
