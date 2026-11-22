import { defineModule } from '~/modules/moduleDefinition';
import { mountSidebar } from '~/modules/layout/sidebars/mountSidebar';

export default defineModule('auto-expand-following', ['Layout', 'Sidebar'], {
  label: 'Auto Expand Following',
  description: 'Shows all followed channels when you load Kick.',
  start: () => mountSidebar('expand'),
});
