import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startAllowDuplicateMessages } from '~/modules/allow-duplicate-messages/allowDuplicateMessages';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Input'],
  label: 'Bypass Duplicate Message Check',
  description: 'Allow you to send the same message multiple times.',
  defaultValue: false,
  effect: (enabled) => {
    if (enabled) return startAllowDuplicateMessages();
  },
});
