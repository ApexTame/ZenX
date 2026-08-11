import type { ChatEvent } from '~/types/events';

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
        {event.input && <div className="reward-user-input">{event.input}</div>}
      </div>
    </div>
  );
}
