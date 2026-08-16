import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';

export const ModuleId = 'highlight-yourself';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'User'],
  label: 'Highlight Yourself',
  description: 'Highlight your own messages',
  defaultValue: false,
  order: 32,
});
