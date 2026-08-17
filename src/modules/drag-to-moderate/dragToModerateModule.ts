import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'drag-to-moderate';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Drag to Moderate',
  description: 'Middle-click and drag or hold Shift and drag to moderate',
  defaultValue: false,
  effect: (): (() => void) => {
    setChatFeature('dragToModerate', true);
    return (): void => setChatFeature('dragToModerate', false);
  },
});
