import { Gift } from 'lucide-react';
import type { ChatEvent } from '~/types/events';

interface GiftedSubscriptionsProps {
  event: Extract<ChatEvent, { kind: 'gift' }>;
}

export function GiftedSubscriptions({ event }: GiftedSubscriptionsProps): React.JSX.Element {
  const firstGift = event.total === event.count;

  return (
    <>
      <div className="zenx-sub-message-container">
        <div className="sub-part">
          <span className="sub-message-icon">
            <Gift width={18} height={18} />
          </span>
          <div className="sub-message-text">
            <span className="sub-username">{event.username}</span>
            <span className="sub-message">
              Gifted <span className="bold">{event.count}</span>{' '}
              {event.count === 1 ? 'subscription.' : 'subscriptions.'}
            </span>
            <span className="sub-message">
              {firstGift
                ? 'This is their first time gifting here.'
                : `They have gifted ${event.total} subscriptions here.`}
            </span>
          </div>
        </div>
      </div>
      {event.recipients.map((recipient, index) => (
        <div key={`${event.id}-${recipient}-${index}`} className="zenx-sub-message-container zenx-gift-recipient">
          <div className="sub-part">
            <span className="sub-message-icon">
              <Gift width={18} height={18} />
            </span>
            <span className="sub-message">
              <span className="sub-username">{event.username}</span> gifted a subscription to{' '}
              <span className="bold">{recipient}</span>.
            </span>
          </div>
        </div>
      ))}
    </>
  );
}
