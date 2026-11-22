import { defineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export default defineModule('drag-to-moderate', ['Chat', 'Moderation'], {
  label: 'Drag to Moderate',
  description: 'Middle-click or Shift-drag messages to moderate them.',
  effect: (enabled) => setChatFeature('dragToModerate', enabled),
});
