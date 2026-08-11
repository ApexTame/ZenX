import SubscriptionIcon from '~/assets/Icons/Kick/SubscriptionIcon';
import type { ChatEvent } from '~/types/events';

interface SubscriptionProps {
  event: Extract<ChatEvent, { kind: 'sub' }>;
}

export function Subscription({ event }: SubscriptionProps): React.JSX.Element {
  if (event.months > 1) {
    return (
      <div className="zenx-sub-message-container">
        <div className="sub-part">
          <span className="sub-message-icon">
            <SubscriptionIcon width={18} height={18} />
          </span>
          <div className="sub-message-text">
            <span className="sub-username">{event.username}</span>
            <span className="sub-message">
              <span className="bold">Subscribed.</span> They've been subscribed for{' '}
              <span className="bold">{event.months}</span> months.
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="zenx-sub-message-container">
      <div className="sub-part">
        <span className="sub-message-icon">
          <SubscriptionIcon width={18} height={18} />
        </span>
        <span className="sub-username">{event.username}</span>
        <div className="sub-message-text">
          <span className="sub-message">
            <span className="bold">Subscribed.</span> for <span className="bold">{event.months}</span> month.
          </span>
          <span className="sub-message">This is their first time subscribing to this channel.</span>
        </div>
      </div>
    </div>
  );
}
