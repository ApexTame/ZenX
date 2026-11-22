import MentionAlerts from '~/modules/chat/mention-alerts/components/MentionAlerts';
import { defineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export default defineModule('mention-alerts', ['Chat', 'Highlights'], {
  label: 'Mention Alerts',
  description: 'Flashes the tab title for mentions and replies.',
  defaultValue: true,
  effect: (enabled) => setChatFeature('mentionAlerts', enabled),
  chat: MentionAlerts,
});
