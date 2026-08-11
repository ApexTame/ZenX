import type { ChatEvent } from '~/types/events';

interface RewardEventProps {
  event: Extract<ChatEvent, { kind: 'reward' }>;
}

export function RewardEvent({ event }: RewardEventProps): React.JSX.Element {
  return (
    <div className="zenx-reward-message-container" style={{ borderLeftColor: event.color }}>
      <div className="reward-content">
        <span className="reward-username" style={{ color: event.color }}>
          {event.username}
        </span>
        <span className="reward-message">
          redeemed <span className="bold">{event.title}</span>
        </span>
        {event.input && <span className="reward-user-input">{event.input}</span>}
      </div>
    </div>
  );
}
