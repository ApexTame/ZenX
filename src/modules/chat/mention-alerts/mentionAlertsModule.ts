import MentionAlerts from '~/modules/chat/mention-alerts/components/MentionAlerts';
import { defineModule } from '~/modules/moduleDefinition';

export default defineModule('mention-alerts', ['Chat', 'Highlights'], {
  label: 'Mention Alerts',
  description: 'Flashes the tab title for mentions and replies.',
  defaultValue: true,
  chat: MentionAlerts,
});
