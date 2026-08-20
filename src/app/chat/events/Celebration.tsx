import SubscriptionIcon from '~/assets/Icons/Kick/SubscriptionIcon';
import { Badges } from '~/app/chat/badges/Badges';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import type { ChatEvent } from '~/types/events';
import type { EmoteMap } from '~/types/emotes';
import { useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';

interface CelebrationEventProps {
  event: Extract<ChatEvent, { kind: 'celebration' }>;
  emotes: EmoteMap;
}

export function CelebrationEvent({ event, emotes }: CelebrationEventProps): React.JSX.Element {
  const usernameStyle = useSevenTvUsernameStyle(event.sender);
  return (
    <div className="zenx-celebration-message-container">
      <div className="celebration-part">
        <span className="celebration-icon">
          <SubscriptionIcon width={18} height={18} />
        </span>
        <div className="celebration-content">
          <span className="celebration-username" style={usernameStyle}>
            {event.username}
          </span>
          <span className="celebration-message">
            Celebrated <span className="bold">{event.months}</span> months in this community.
          </span>
        </div>
      </div>
      {event.message && (
        <div className="message-part">
          <Badges sender={event.sender} includeSprites={false} />
          <span className="sub-username" style={usernameStyle}>
            {event.username}:
          </span>
          <span className="message-text">
            <MessageTokens content={event.message} emotes={emotes} />
          </span>
        </div>
      )}
    </div>
  );
}
