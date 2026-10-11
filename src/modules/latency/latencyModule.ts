import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startLatency } from '~/modules/latency/mountLatency';

export const ModuleId = 'latency';

export const Module = DefineModule('SELECT', {
  category: [Categorys.Video, 'Player'],
  label: 'Latency',
  description: 'Shows live-stream delay from the server to your player.',
  options: [
    { label: 'Disabled', value: 'disabled', description: 'Hide the latency display.' },
    { label: 'Video player', value: 'player', description: 'Show latency over the video player.' },
    { label: 'Chat header', value: 'chat', description: 'Show latency in the chat header.' },
  ],
  defaultValue: 'disabled',
  effect: (value): (() => void) | undefined =>
    value === 'player' || value === 'chat' ? startLatency(value) : undefined,
});
