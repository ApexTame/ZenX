import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { DefaultMentionColor, MentionColorSettingId } from '~/modules/highlight-users/highlightUsers';

export const ModuleId = MentionColorSettingId;

export const Module = DefineModule('COLOR', {
  category: [Categorys.Chat, 'Highlights'],
  label: 'Mention color',
  description: 'Sets the highlight color for messages that mention you.',
  defaultValue: DefaultMentionColor,
});
