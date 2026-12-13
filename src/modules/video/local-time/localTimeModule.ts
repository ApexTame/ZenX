import { startLocalTime } from '~/modules/video/local-time/localTime';
import { defineModule } from '~/modules/moduleDefinition';

export default defineModule('local-time', ['Video', 'VODs & Clips'], {
  label: 'Local Time',
  description: 'Shows your local time when you hover over a live or VOD seek bar or pause a VOD.',
  start: startLocalTime,
});
