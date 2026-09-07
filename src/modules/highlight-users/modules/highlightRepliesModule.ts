import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';

export const ModuleId = 'highlight-replies';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Highlights'],
  label: 'Replies and mentions',
  description: 'Highlights messages that reply to or mention you.',
  defaultValue: true,
});
