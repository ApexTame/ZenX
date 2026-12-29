import type { ChatEvent as ChatEventValue } from '~/types/events';
import { useChatContext } from '~/app/chat/ChatContext';
import { CelebrationEvent } from '~/app/chat/events/Celebration';
import { GiftedSubscriptions } from '~/app/chat/events/GiftedSubscriptions';
import { RaidEvent } from '~/app/chat/events/RaidEvent';
import { KicksEvent } from '~/app/chat/events/KicksEvent';
import { RewardEvent } from '~/app/chat/events/RewardEvent';
import { Subscription } from '~/app/chat/events/Subscription';
import { SeventvEmoteUpdate } from '~/app/chat/events/SeventvEmoteUpdate';
import { formatModerationEvent } from '~/common/chat/moderation';

export function ChatEvent({
  event,
  active,
  showModerationState,
}: {
  event: ChatEventValue;
  active: boolean;
  showModerationState: boolean;
}): React.JSX.Element {
  const { settings } = useChatContext();
  switch (event.kind) {
    case 'sub':
      return <Subscription event={event} />;
    case 'celebration':
      return <CelebrationEvent event={event} emotes={settings.emotes} />;
    case 'gift':
      return <GiftedSubscriptions event={event} />;
    case 'raid':
      return <RaidEvent event={event} />;
    case 'kicks':
      return (
        <KicksEvent event={event} active={active} emotes={settings.emotes} showModerationState={showModerationState} />
      );
    case 'reward':
      return <RewardEvent event={event} />;
    case 'seventv-emote':
      return <SeventvEmoteUpdate event={event} />;
    default:
      return (
        <div className="zenx-event-moderation" role={event.kind === 'system' ? 'status' : undefined}>
          <span>{event.kind === 'system' ? event.text : formatModerationEvent(event)}</span>
        </div>
      );
  }
}
