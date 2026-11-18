import { DefineModule } from '~/modules/moduleDefinition';
import { Categorys } from '~/app/settings/settings';
import { hasKeywordRules, subscribeKeywordRules } from '~/db/chatData';
import { KeywordRulesEditor } from '~/modules/keyword-moderation/components/KeywordRulesEditor';
import { ModeratedChannelsEditor } from '~/modules/moderated-channels/components/ModeratedChannelsEditor';

export const ModuleId = 'keyword-moderation-rules';

export const Module = DefineModule('EDITOR', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Keyword Moderation Rules',
  description: 'Manage blocked phrases, regex, and moderation actions.',
  placement: 'end',
  editor: KeywordRulesEditor,
  hasData: hasKeywordRules,
  subscribe: subscribeKeywordRules,
});

export const Modules = {
  'moderated-channels': DefineModule('EDITOR', {
    category: [Categorys.Chat, 'Moderation'],
    label: 'Moderated Channels',
    description: 'Manage the Kick channels where you have moderator access.',
    placement: 'end',
    buttonLabel: 'Manage',
    editor: ModeratedChannelsEditor,
  }),
};
