import { startLatency } from '~/modules/video/latency/mountLatency';
import { defineModule, select } from '~/modules/moduleDefinition';

export default defineModule(
  'latency',
  ['Video', 'Player'],
  select({
    label: 'Latency',
    description: 'Shows live-stream delay from the server to your player.',
    defaultValue: 'disabled',
    options: [
      { label: 'Disabled', value: 'disabled', description: 'Hide the latency display.' },
      { label: 'Video player', value: 'player', description: 'Show latency over the video player.' },
      { label: 'Chat header', value: 'chat', description: 'Show latency in the chat header.' },
    ],
    effect: (value) => (value === 'player' || value === 'chat' ? startLatency(value) : undefined),
  }),
);
