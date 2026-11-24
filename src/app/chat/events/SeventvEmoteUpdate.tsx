import { useState } from 'react';
import SeventvIcon from '~/assets/Icons/BrandIcons/SeventvIcon';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import type { ChatEvent } from '~/types/events';

interface SeventvEmoteUpdateProps {
  event: Extract<ChatEvent, { kind: 'seventv-emote' }>;
}

export function SeventvEmoteUpdate({ event }: SeventvEmoteUpdateProps): React.JSX.Element {
  const [expanded, setExpanded] = useState(true);
  const action = event.action === 'added' ? 'Added' : 'Deleted';
  const destination = event.action === 'added' ? 'to' : 'from';

  return (
    <div className="zenx-event-emote-set" data-collapsed={!expanded || undefined}>
      <button
        className="seventv-update-title"
        aria-expanded={expanded}
        onClick={() => setExpanded((current) => !current)}
      >
        <span className="seventv-mark">
          <SeventvIcon />
        </span>
        <span className="seventv-action">{action} Emote</span>
        {event.actor && <span className="seventv-actor">{event.actor}</span>}
        <ChevronDownIcon aria-hidden="true" />
      </button>
      <div className="seventv-update-content">
        <div>
          <img src={event.emote.imageUrl} alt={event.emote.name} />
          <span>
            <span className="seventv-emote-name">{event.emote.name}</span> was {event.action} {destination} the set
          </span>
        </div>
      </div>
    </div>
  );
}
