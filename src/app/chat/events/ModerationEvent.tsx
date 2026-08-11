import { formatModerationDuration } from '~/common/messages';
import type { ChatEvent } from '~/types/events';

type ModerationValue = Extract<ChatEvent, { kind: 'ban' | 'unban' | 'timeout' | 'untimeout' }>;

interface ModerationEventProps {
  event: ModerationValue;
}

function getAction(event: ModerationValue): string {
  if (event.kind === 'ban') return `permanently banned ${event.username}.`;
  if (event.kind === 'unban') return `unbanned ${event.username}.`;
  if (event.kind === 'untimeout') return `removed ${event.username}'s timeout.`;
  return `timed out ${event.username} for ${formatModerationDuration(event.duration)}.`;
}

export function ModerationEvent({ event }: ModerationEventProps): React.JSX.Element {
  return (
    <div className="zenx-moderation-message-container">
      <div className="mod-part">
        <span className="mod-username">{event.moderator}</span>
        <span className="mod-message"> {getAction(event)}</span>
      </div>
    </div>
  );
}
