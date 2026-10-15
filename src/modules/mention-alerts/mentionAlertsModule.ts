import { Categorys } from '~/app/settings/settings';
import MentionAlerts from '~/modules/mention-alerts/components/MentionAlerts';
import { DefineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'mention-alerts';
export const Chat = MentionAlerts;

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Highlights'],
  label: 'Mention Alerts',
  description: 'Flashes the tab title for mentions and replies.',
  defaultValue: true,
  effect: (enabled): void => setChatFeature('mentionAlerts', enabled),
});
