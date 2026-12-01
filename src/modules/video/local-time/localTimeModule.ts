import { startLocalTime } from '~/modules/video/local-time/localTime';
import { defineModule } from '~/modules/moduleDefinition';

export default defineModule('local-time', ['Video', 'VODs & Clips'], {
  label: 'Local Time',
  description: 'Shows when a moment in a VOD happened in your time zone.',
  start: startLocalTime,
});
