import type { ChatEvent } from '~/types/events';

interface RaidEventProps {
  event: Extract<ChatEvent, { kind: 'raid' }>;
}

export function RaidEvent({ event }: RaidEventProps): React.JSX.Element {
  return (
    <div className="zenx-raid-message-container">
      <div className="raid-part">
        <span className="raid-username bold">{event.username} </span>
        <span className="raid-text">
          raided you with <span className="bold">{event.viewers.toLocaleString('en-US')}</span> viewers
        </span>
        <span>.</span>
      </div>
    </div>
  );
}
