import { defineModule } from '~/modules/moduleDefinition';
import { startAutoTheatreMode } from '~/modules/video/auto-theatre-mode/autoTheatreMode';

export default defineModule('auto-theatre-mode', ['Video', 'Player'], {
  label: 'Auto Theatre Mode',
  description: 'Automatically opens streams in theatre mode.',
  start: startAutoTheatreMode,
});
