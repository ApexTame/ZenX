import { hasKeywordRules, subscribeKeywordRules } from '~/db/chatData';
import { KeywordRulesEditor } from '~/modules/chat/keyword-moderation/components/KeywordRulesEditor';
import { ModeratedChannelsEditor } from '~/modules/chat/moderated-channels/components/ModeratedChannelsEditor';
import { defineModules, editor } from '~/modules/moduleDefinition';

export default defineModules(['Chat', 'Moderation'], {
  'keyword-moderation-rules': editor({
    label: 'Keyword Moderation Rules',
    description: 'Manage blocked phrases, regex, and moderation actions.',
    placement: 'end',
    editor: KeywordRulesEditor,
    hasData: hasKeywordRules,
    subscribe: subscribeKeywordRules,
  }),
  'moderated-channels': editor({
    label: 'Moderated Channels',
    description: 'Manage the Kick channels where you have moderator access.',
    placement: 'end',
    buttonLabel: 'Manage',
    editor: ModeratedChannelsEditor,
  }),
});
