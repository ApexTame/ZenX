import { defineModule } from '~/modules/moduleDefinition';
import { showHiddenViewerCount } from '~/modules/layout/show-hidden-viewer-count/showHiddenViewerCount';

export default defineModule('show-hidden-viewer-count', ['Layout', 'Sidebar'], {
  label: 'Show Hidden Viewer Count',
  description: 'Shows viewer counts hidden by streamers.',
  start: showHiddenViewerCount,
});
