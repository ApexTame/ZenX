import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';

export const ModuleId = 'highlight-replies';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'User'],
  label: 'Replies and mentions',
  description: 'Highlight messages that reply to you or mention your username',
  defaultValue: true,
  order: 33,
});
