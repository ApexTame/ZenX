import { DefineModule } from '~/common/DefineModule';
import { Categorys } from '~/app/settings/settings';
import { hasKeywordRules, subscribeKeywordRules } from '~/db/database';
import { KeywordRulesEditor } from '~/modules/keyword-moderation/KeywordRulesEditor';

export const ModuleId = 'keyword-moderation-rules';

export const Module = DefineModule('EDITOR', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Keyword Moderation Rules',
  description: 'Match blocked phrases and automatically delete, timeout, or ban the sender.',
  placement: 'end',
  editor: KeywordRulesEditor,
  hasData: hasKeywordRules,
  subscribe: subscribeKeywordRules,
});
