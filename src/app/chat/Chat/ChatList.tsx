import type { ModerationController } from '~/composables/useModeration';
import type { KickChatSender, MentionClickHandler } from '~/types/chat';
import type { ChatEvent, ChatFeedItem } from '~/types/events';
import type { EmoteMap } from '~/types/emotes';
import type { UserCardRequest } from '~/types/user';
import type { HighlightMessageSettings, HighlightUsersSettings } from '~/types/highlight';
import { CelebrationEvent } from '~/app/chat/events/Celebration';
import { GiftedSubscriptions } from '~/app/chat/events/GiftedSubscriptions';
import { RaidEvent } from '~/app/chat/events/RaidEvent';
import { KicksEvent } from '~/app/chat/events/KicksEvent';
import { ModerationEvent } from '~/app/chat/events/ModerationEvent';
import { RewardEvent } from '~/app/chat/events/RewardEvent';
import { Subscription } from '~/app/chat/events/Subscription';
import { SeventvEmoteUpdate } from '~/app/chat/events/SeventvEmoteUpdate';
import { ChatMessage } from '~/app/chat/Chat/ChatMessage';
import { useChatFeature } from '~/composables/useChatFeature';
import { getVisibleChatFeed } from '~/common/chat/chatFeed';
import type { KickChatActions } from '~/common/chat/kickChatHook';

interface ChatListProps {
  items: ChatFeedItem[];
  moderation: ModerationController;
  emotes: EmoteMap;
  replayStartedAt?: number;
  highlightSettings: HighlightUsersSettings | null;
  highlightMessageSettings: HighlightMessageSettings;
  currentUsername: string | null;
  zenxAccentColor: string;
  firstLiveMessageId: string | null;
  onUserClick: (request: UserCardRequest) => void;
  chatters: Map<string, KickChatSender>;
  onMentionClick: MentionClickHandler;
  chatActions: KickChatActions;
  isVod: boolean;
}

function renderEvent(event: ChatEvent, emotes: EmoteMap): React.JSX.Element {
  if (event.kind === 'sub') return <Subscription event={event} />;
  if (event.kind === 'celebration') return <CelebrationEvent event={event} emotes={emotes} />;
  if (event.kind === 'gift') return <GiftedSubscriptions event={event} />;
  if (event.kind === 'raid') return <RaidEvent event={event} />;
  if (event.kind === 'kicks') return <KicksEvent event={event} emotes={emotes} />;
  if (event.kind === 'reward') return <RewardEvent event={event} />;
  if (event.kind === 'seventv-emote') return <SeventvEmoteUpdate event={event} />;
  return <ModerationEvent event={event} />;
}

export function ChatList({
  items,
  moderation,
  emotes,
  replayStartedAt,
  highlightSettings,
  highlightMessageSettings,
  currentUsername,
  zenxAccentColor,
  firstLiveMessageId,
  onUserClick,
  chatters,
  onMentionClick,
  chatActions,
  isVod,
}: ChatListProps): React.JSX.Element {
  const viewerModerationEvents = useChatFeature('moderationEvents');
  const showModerationState = moderation.access.canModerate || viewerModerationEvents;
  const visibleItems = getVisibleChatFeed(items, showModerationState);

  return (
    <main className={`zenx-chat-list${isVod ? ' vod' : ''}`}>
      {visibleItems.map((item) => (
        <div key={`${item.kind}-${item.id}`} className="zenx-message">
          {item.kind === 'message' && item.id === firstLiveMessageId && (
            <div className="zenx-new-messages">
              <span>New messages</span>
            </div>
          )}
          {item.kind === 'message' ? (
            <ChatMessage
              message={item.message}
              moderation={moderation}
              emotes={emotes}
              replayStartedAt={replayStartedAt}
              highlightSettings={highlightSettings}
              highlightMessageSettings={highlightMessageSettings}
              currentUsername={currentUsername}
              zenxAccentColor={zenxAccentColor}
              showModerationState={showModerationState}
              onUserClick={onUserClick}
              chatters={chatters}
              onMentionClick={onMentionClick}
              chatActions={chatActions}
              isVod={isVod}
            />
          ) : (
            renderEvent(item.event, emotes)
          )}
        </div>
      ))}
    </main>
  );
}
