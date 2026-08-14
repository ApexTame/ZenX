import type { ChatEvent } from '~/types/events';
import type { EmoteMap } from '~/types/emotes';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';

const rewardEmotes: EmoteMap = new Map();

interface RewardEventProps {
  event: Extract<ChatEvent, { kind: 'reward' }>;
}

export function RewardEvent({ event }: RewardEventProps): React.JSX.Element {
  return (
    <div className="zenx-reward-message-container" style={{ borderLeftColor: event.color }}>
      <div className="reward-content">
        <div className="reward-username" style={{ color: event.color }}>
          {event.username}
        </div>
        <div className="reward-message">
          has redeemed <span className="bold">{event.title}</span>
        </div>
        {event.input && (
          <div className="reward-user-input">
            <MessageTokens content={event.input} emotes={rewardEmotes} />
          </div>
        )}
      </div>
    </div>
  );
}
