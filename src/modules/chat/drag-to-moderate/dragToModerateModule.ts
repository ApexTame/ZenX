import { defineModule } from '~/modules/moduleDefinition';

export default defineModule('drag-to-moderate', ['Chat', 'Moderation'], {
  label: 'Drag to Moderate',
  description: 'Middle-click or Shift-drag messages to moderate them.',
});
