import { Badges } from '~/app/chat/badges/Badges';
import { UserCardDetails } from '~/app/chat/user-card/UserCardDetails';
import { useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';
import { ChatSearchUserMessages } from '~/modules/chat/chat-search/components/ChatSearchUserMessages';
import { Avatar } from '~/UI/Avatar';
import type { KickChatSender } from '~/types/chat';
import type { UserCardProfile } from '~/types/user';
import type { ChatSearchPanelState } from '~/modules/chat/chat-search/useChatSearchPanel';
import { useChatSearchUserHistory } from '~/modules/chat/chat-search/useChatSearchUserHistory';

interface ChatSearchUserProfileProps {
  sender: KickChatSender;
  profile: UserCardProfile;
  onCopy: ChatSearchPanelState['copy'];
  onSeek: ChatSearchPanelState['seek'];
}

export function ChatSearchUserProfile({
  sender,
  profile,
  onCopy,
  onSeek,
}: ChatSearchUserProfileProps): React.JSX.Element {
  const { history, scroller, onScroll } = useChatSearchUserHistory(sender);
  const usernameStyle = useSevenTvUsernameStyle(history.sender);
  const identity = {
    ...sender,
    identity: {
      ...history.sender.identity,
      badges: profile.badges?.length ? profile.badges : history.sender.identity.badges,
      badges_v2: profile.badgesV2?.length ? profile.badgesV2 : history.sender.identity.badges_v2,
    },
  };

  return (
    <div className="zenx-chat-search-scroll zenx-chat-search-user-scroll" ref={scroller} onScroll={onScroll}>
      <div className="zenx-chat-search-user-profile">
        <div className="zenx-chat-search-user-identity">
          <Avatar
            className="zenx-chat-search-user-avatar"
            userId={sender.id}
            username={sender.username}
            profileImageUrl={profile.profileImageUrl}
          />
          <div>
            <Badges sender={identity} />
            <a
              href={`https://kick.com/${encodeURIComponent(sender.slug)}`}
              target="_blank"
              rel="noreferrer"
              style={usernameStyle}
            >
              {sender.username}
            </a>
          </div>
        </div>
        <UserCardDetails profile={profile} />
        {profile.banned && <span className="zenx-chat-search-error">Active ban or timeout in this channel</span>}
        <ChatSearchUserMessages sender={identity} history={history} onCopy={onCopy} onSeek={onSeek} />
      </div>
    </div>
  );
}
