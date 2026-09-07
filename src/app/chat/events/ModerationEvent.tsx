import { formatModerationEvent } from '~/common/chat/moderation';
import type { ChatEvent } from '~/types/events';

type ModerationValue = Extract<ChatEvent, { kind: 'ban' | 'unban' | 'timeout' | 'untimeout' | 'clear-prevented' }>;

interface ModerationEventProps {
  event: ModerationValue;
}

export function ModerationEvent({ event }: ModerationEventProps): React.JSX.Element {
  return (
    <div className="zenx-moderation-message-container">
      <span>{formatModerationEvent(event)}</span>
    </div>
  );
}
