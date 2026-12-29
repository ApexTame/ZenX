import { formatLocaleNumber } from '~/common/locale';
import type { ChatEvent } from '~/types/events';

interface RaidEventProps {
  event: Extract<ChatEvent, { kind: 'raid' }>;
}

export function RaidEvent({ event }: RaidEventProps): React.JSX.Element {
  return (
    <div className="zenx-event-raid">
      <span className="raid-username bold">{event.username} </span>
      raided you with <span className="bold">{formatLocaleNumber(event.viewers)}</span> viewers.
    </div>
  );
}
