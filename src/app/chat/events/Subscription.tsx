import SubscriptionIcon from '~/assets/Icons/Kick/SubscriptionIcon';
import type { ChatEvent } from '~/types/events';

interface SubscriptionProps {
  event: Extract<ChatEvent, { kind: 'sub' }>;
}

export function Subscription({ event }: SubscriptionProps): React.JSX.Element {
  const isFirstSubscription = event.months <= 1;

  return (
    <div className="zenx-sub-message-container">
      <div className="sub-part">
        <span className="sub-message-icon">
          <SubscriptionIcon width={18} height={18} />
        </span>
        <span className="sub-username">{event.username}</span>
        <div className="sub-message-text">
          <span className="sub-message">
            <span className="bold">Subscribed.</span>{' '}
            {isFirstSubscription ? (
              "It's their first time subscribing to this community."
            ) : (
              <>
                It's their <span className="bold">{event.months}</span> months subscribing to this community.
              </>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
