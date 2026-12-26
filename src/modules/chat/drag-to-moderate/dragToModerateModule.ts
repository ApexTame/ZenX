import { defineModule } from '~/modules/moduleDefinition';

export default defineModule('drag-to-moderate', ['Chat', 'Moderation'], {
  label: 'Drag to Moderate',
  description: 'Drag a message with the middle mouse button or hold Shift and scroll over it to moderate.',
});
