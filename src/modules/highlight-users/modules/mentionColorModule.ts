import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { DefaultMentionColor, MentionColorSettingId } from '~/modules/highlight-users/highlightUsers';

export const ModuleId = MentionColorSettingId;

export const Module = DefineModule('COLOR', {
  category: [Categorys.Chat, 'User'],
  label: 'Mention color',
  description: 'Used when a message mentions your username, with or without @.',
  defaultValue: DefaultMentionColor,
});
