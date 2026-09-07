import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'drag-to-moderate';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Drag to Moderate',
  description: 'Middle-click or Shift-drag messages to moderate them.',
  defaultValue: false,
  effect: (enabled): void => setChatFeature('dragToModerate', enabled),
});
