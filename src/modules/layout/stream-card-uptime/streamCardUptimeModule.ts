import { defineModule } from '~/modules/moduleDefinition';
import { mountStreamCardUptime } from '~/modules/layout/stream-card-uptime/mountStreamCardUptime';

export default defineModule('stream-card-uptime', ['Layout', 'Browse'], {
  label: 'Show Stream Uptime',
  description: 'Shows Uptime on Stream Preview Cards',
  start: mountStreamCardUptime,
});
