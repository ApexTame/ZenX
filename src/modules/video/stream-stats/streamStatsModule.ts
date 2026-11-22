import { defineModule } from '~/modules/moduleDefinition';
import { mountStreamStats } from '~/modules/video/stream-stats/mountStreamStats';

export default defineModule('stream-stats', ['Video', 'Player'], {
  label: 'Stream Stats',
  description: 'View current stream quality, FPS, bitrate, and more.',
  start: mountStreamStats,
});
