import { formatLocaleNumber } from '~/common/locale';
import type { ChatEvent } from '~/types/events';

interface RaidEventProps {
  event: Extract<ChatEvent, { kind: 'raid' }>;
}

export function RaidEvent({ event }: RaidEventProps): React.JSX.Element {
  return (
    <div className="zenx-event-raid">
      <div className="raid-part">
        <span className="raid-username bold">{event.username} </span>
        <span className="raid-text">
          raided you with <span className="bold">{formatLocaleNumber(event.viewers)}</span> viewers
        </span>
        <span>.</span>
      </div>
    </div>
  );
}
