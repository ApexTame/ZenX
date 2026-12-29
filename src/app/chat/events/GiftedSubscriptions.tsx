import GiftIcon from '~/assets/Icons/ChatIcons/GiftIcon';
import type { ChatEvent } from '~/types/events';

interface GiftedSubscriptionsProps {
  event: Extract<ChatEvent, { kind: 'gift' }>;
}

function GiftRow({ username, children }: { username: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="zenx-event-sub">
      <div className="sub-part">
        <span className="sub-message-icon">
          <GiftIcon width={18} height={18} />
        </span>
        <div className="sub-message-text">
          <span className="sub-username bold">{username}</span>
          {children}
        </div>
      </div>
    </div>
  );
}

export function GiftedSubscriptions({ event }: GiftedSubscriptionsProps): React.JSX.Element {
  const singleGift = event.count <= 1 && Boolean(event.recipients[0]);
  const recipients = singleGift ? event.recipients.slice(0, 1) : event.recipients;

  return (
    <>
      {!singleGift && (
        <GiftRow username={event.username}>
          <span className="sub-message">
            is gifting <span className="bold">{event.count}</span>{' '}
            {event.count === 1 ? 'Subscription' : 'Subscriptions'}.
          </span>
          {event.total === event.count && (
            <span className="sub-message">it's their first time gifting in this community.</span>
          )}
          {event.total !== null && event.total > event.count && (
            <span className="sub-message">
              They've gifted a total of <span className="bold">{event.total}</span> subscriptions in this community.
            </span>
          )}
        </GiftRow>
      )}
      {recipients.map((recipient, index) => (
        <GiftRow key={`${event.id}-${recipient}-${index}`} username={event.username}>
          <span className="sub-message">
            Gifted a Subscription to <span className="bold">{recipient}</span>
          </span>
        </GiftRow>
      ))}
    </>
  );
}
