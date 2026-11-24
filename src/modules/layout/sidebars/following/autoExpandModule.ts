import { defineModule } from '~/modules/moduleDefinition';
import { acquireSidebarFeature } from '~/modules/layout/sidebars/following/sidebarCoordinator';

export default defineModule('auto-expand-following', ['Layout', 'Sidebar'], {
  label: 'Auto Expand Following',
  description: 'Shows all followed channels when you load Kick.',
  start: () => acquireSidebarFeature('expand'),
});
