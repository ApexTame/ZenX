import GiftIcon from '~/assets/Icons/ChatIcons/GiftIcon';
import type { ChatEvent } from '~/types/events';

interface GiftedSubscriptionsProps {
  event: Extract<ChatEvent, { kind: 'gift' }>;
}

export function GiftedSubscriptions({ event }: GiftedSubscriptionsProps): React.JSX.Element | null {
  const firstRecipient = event.recipients[0];
  if (!firstRecipient) return null;

  if (event.count <= 1) {
    return (
      <div className="zenx-sub-message-container">
        <div className="sub-part">
          <span className="sub-message-icon">
            <GiftIcon width={18} height={18} />
          </span>
          <div className="sub-message-text">
            <span className="sub-username bold">{event.username}</span>
            <span className="sub-message">
              Gifted a Subscription to <span className="bold">{firstRecipient}</span>
            </span>
          </div>
        </div>
      </div>
    );
  }

  const firstGift = event.total === event.count;

  return (
    <>
      <div className="zenx-sub-message-container">
        <div className="sub-part">
          <span className="sub-message-icon">
            <GiftIcon width={18} height={18} />
          </span>
          <div className="sub-message-text">
            <span className="sub-username bold">{event.username}</span>
            <span className="sub-message">
              is gifting <span className="bold">{event.count}</span> Subscriptions.
            </span>
            {firstGift ? (
              <span className="sub-message">it's their first time gifting in this community.</span>
            ) : (
              <span className="sub-message">
                They've gifted a total of <span className="bold">{event.total}</span> subscriptions in this community.
              </span>
            )}
          </div>
        </div>
      </div>
      {event.recipients.map((recipient, index) => (
        <div key={`${event.id}-${recipient}-${index}`} className="zenx-sub-message-container" data-gift-recipient="">
          <div className="sub-part">
            <span className="sub-message-icon">
              <GiftIcon width={18} height={18} />
            </span>
            <div className="sub-message-text">
              <span className="sub-username bold">{event.username}</span>
              <span className="sub-message">
                Gifted a Subscription to <span className="bold">{recipient}</span>
              </span>
            </div>
          </div>
        </div>
      ))}
    </>
  );
}
