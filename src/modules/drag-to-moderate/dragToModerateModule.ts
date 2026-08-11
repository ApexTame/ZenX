import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'drag-to-moderate';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Drag to Moderate',
  description: 'Middle-drag a message, or hold Shift while dragging to moderate',
  defaultValue: false,
  effect: (): (() => void) => {
    setChatFeature('dragToModerate', true);
    return (): void => setChatFeature('dragToModerate', false);
  },
});
