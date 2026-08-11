import SubscriptionIcon from '~/assets/Icons/Kick/SubscriptionIcon';
import type { ChatEvent } from '~/types/events';

interface SubscriptionProps {
  event: Extract<ChatEvent, { kind: 'sub' }>;
}

export function Subscription({ event }: SubscriptionProps): React.JSX.Element {
  const firstSubscription = event.months === 1;

  return (
    <div className="zenx-sub-message-container">
      <div className="sub-part">
        <span className="sub-message-icon">
          <SubscriptionIcon width={18} height={18} />
        </span>
        <div className="sub-message-text">
          <span className="sub-username">{event.username}</span>
          <span className="sub-message">
            <span className="bold">Subscribed.</span>{' '}
            {firstSubscription ? 'for 1 month.' : `for ${event.months} months.`}
          </span>
          {firstSubscription && <span className="sub-message">This is their first time subscribing.</span>}
          {event.message && <span className="sub-message sub-user-message">{event.message}</span>}
        </div>
      </div>
    </div>
  );
}
