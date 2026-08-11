import KicksIcon from '~/assets/Icons/Kick/KicksIcon';
import type { ChatEvent } from '~/types/events';

interface KicksEventProps {
  event: Extract<ChatEvent, { kind: 'kicks' }>;
}

export function KicksEvent({ event }: KicksEventProps): React.JSX.Element {
  return (
    <div className="zenx-kicks-container">
      <div className="kicks-part">
        <span className="kicks-message-icon">
          <KicksIcon width={18} height={18} />
        </span>
        <div className="kicks-message-text">
          <span className="kicks-username">{event.username}</span>
          <span className="kicks-message">
            Sent <span className="bold">{event.amount.toLocaleString('en-US')}</span> {event.giftName}.
          </span>
          {event.message && <span className="kicks-message">{event.message}</span>}
        </div>
      </div>
    </div>
  );
}
