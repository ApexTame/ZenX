import type { ChatEvent } from '~/types/events';

interface HostEventProps {
  event: Extract<ChatEvent, { kind: 'host' }>;
}

export function HostEvent({ event }: HostEventProps): React.JSX.Element {
  return (
    <div className="zenx-raid-message-container">
      <div className="raid-part">
        <span className="raid-username">{event.username}</span>
        <span className="raid-text"> hosted with </span>
        <span className="bold">{event.viewers.toLocaleString('en-US')}</span>
        <span className="raid-text"> viewers.</span>
      </div>
    </div>
  );
}
