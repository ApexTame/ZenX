import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';

export const ModuleId = 'highlight-yourself';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Highlights'],
  label: 'Highlight Yourself',
  description: 'Highlights your own messages.',
  defaultValue: false,
});
