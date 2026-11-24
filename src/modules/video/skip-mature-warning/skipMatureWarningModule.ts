import { defineModule } from '~/modules/moduleDefinition';
import { startSkipMatureWarning } from '~/modules/video/skip-mature-warning/skipMatureWarning';

export default defineModule('skip-mature-warning', ['Video', 'Player'], {
  label: 'Skip 18+ Warning',
  description: 'Automatically dismisses the mature-content warning.',
  start: startSkipMatureWarning,
});
