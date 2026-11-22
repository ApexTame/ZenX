import { HighlightUsersEditor } from '~/modules/chat/highlight-users/components/HighlightUsersEditor';
import {
  DefaultMentionColor,
  hasHighlightUsersSettings,
  HighlightRepliesSettingId,
  HighlightSelfSettingId,
  MentionColorSettingId,
  ReplyColorSettingId,
  subscribeHighlightUsersSettings,
} from '~/modules/chat/highlight-users/highlightUsers';
import { color, defineModules, editor, toggle } from '~/modules/moduleDefinition';
import { DefaultZenXAccentColor } from '~/modules/appearance/zenx-accent-color/zenxAccentColor';

export default defineModules(['Chat', 'Highlights'], {
  'highlight-users': editor({
    label: 'Highlight Users',
    description: 'Highlights selected users with custom colors.',
    editor: HighlightUsersEditor,
    hasData: hasHighlightUsersSettings,
    subscribe: subscribeHighlightUsersSettings,
  }),
  [HighlightRepliesSettingId]: toggle({
    label: 'Replies and Mentions',
    description: 'Highlights messages that reply to or mention you.',
    defaultValue: true,
    children: {
      [MentionColorSettingId]: color({
        label: 'Mention Color',
        description: 'Sets the highlight color for messages that mention you.',
        defaultValue: DefaultMentionColor,
      }),
      [ReplyColorSettingId]: color({
        label: 'Reply Color',
        description: 'Sets the highlight color for replies to you.',
        defaultValue: DefaultZenXAccentColor,
      }),
    },
  }),
  [HighlightSelfSettingId]: toggle({
    label: 'Highlight Yourself',
    description: 'Highlights your own messages.',
  }),
});
