import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startLatency } from '~/modules/latency/latency';

export const ModuleId = 'latency';

export const Module = DefineModule('SELECT', {
  category: [Categorys.Video, 'Player'],
  label: 'Latency',
  description: 'Shows how far the live stream is behind.',
  options: [
    { label: 'Disabled', value: 'disabled' },
    { label: 'Video player', value: 'player' },
    { label: 'Chat header', value: 'chat' },
  ],
  defaultValue: 'disabled',
  effect: (value): (() => void) | undefined =>
    value === 'player' || value === 'chat' ? startLatency(value) : undefined,
});
