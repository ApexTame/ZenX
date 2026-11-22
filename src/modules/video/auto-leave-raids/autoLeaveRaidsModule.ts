import { defineModule } from '~/modules/moduleDefinition';
import { startAutoLeaveRaids } from '~/modules/video/auto-leave-raids/autoLeaveRaids';

export default defineModule('auto-leave-raids', ['Video', 'Player'], {
  label: 'Auto Leave Raids',
  description: 'Automatically leaves incoming raids.',
  start: startAutoLeaveRaids,
});
