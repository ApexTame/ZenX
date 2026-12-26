import { Badges, SubscriberBadgeProvider } from '~/app/chat/badges/Badges';
import { UserCardDetails } from '~/app/chat/user-card/UserCardDetails';
import { useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';
import { ChatSearchUserMessages } from '~/modules/chat/chat-search/components/ChatSearchUserMessages';
import type { SearchPanelState } from '~/modules/chat/chat-search/hooks/useSearchPanel';
import { useUserHistory } from '~/modules/chat/chat-search/hooks/useUserHistory';
import type { KickChatSender } from '~/types/chat';
import type { UserCardProfile } from '~/types/user';
import { Avatar } from '~/UI/Avatar';

interface ChatSearchUserProfileProps {
  sender: KickChatSender;
  profile: UserCardProfile;
  channel: string;
  isCurrentChannel: boolean;
  onCopy: SearchPanelState['copy'];
  onSeek: SearchPanelState['seek'];
}

interface UserProfileCardProps {
  sender: KickChatSender;
  resolvedSender: KickChatSender;
  profile: UserCardProfile;
  channel: string;
}

function buildResolvedIdentity(
  sender: KickChatSender,
  resolvedSender: KickChatSender,
  profile: UserCardProfile,
): KickChatSender {
  return {
    ...sender,
    identity: {
      ...resolvedSender.identity,
      badges: profile.badges?.length ? profile.badges : resolvedSender.identity.badges,
      badges_v2: profile.badgesV2?.length ? profile.badgesV2 : resolvedSender.identity.badges_v2,
    },
  };
}

function UserProfileCard({ sender, resolvedSender, profile, channel }: UserProfileCardProps): React.JSX.Element {
  const usernameStyle = useSevenTvUsernameStyle(resolvedSender);
  const identity = buildResolvedIdentity(sender, resolvedSender, profile);

  return (
    <div className="user-card">
      <div className="user-identity">
        <Avatar
          className="user-avatar"
          live={profile.isLive}
          userId={sender.id}
          username={sender.username}
          profileImageUrl={profile.profileImageUrl}
        />
        <div className="user-meta">
          <div className="user-tag">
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
          <span className="user-channel">in {channel}</span>
        </div>
      </div>
      <UserCardDetails profile={profile} />
      {profile.banned && <span className="user-ban">Active ban or timeout in {channel}</span>}
    </div>
  );
}

function CurrentChannelUserProfile({
  sender,
  profile,
  channel,
  onCopy,
  onSeek,
}: Omit<ChatSearchUserProfileProps, 'isCurrentChannel'>): React.JSX.Element {
  const { history, scroller, onScroll } = useUserHistory(sender);
  const identity = buildResolvedIdentity(sender, history.sender, profile);

  return (
    <div className="zenx-search-timeline" ref={scroller} onScroll={onScroll}>
      <div className="zenx-search-user">
        <UserProfileCard sender={sender} resolvedSender={history.sender} profile={profile} channel={channel} />
        <ChatSearchUserMessages sender={identity} history={history} onCopy={onCopy} onSeek={onSeek} />
      </div>
    </div>
  );
}

export function ChatSearchUserProfile({
  sender,
  profile,
  channel,
  isCurrentChannel,
  onCopy,
  onSeek,
}: ChatSearchUserProfileProps): React.JSX.Element {
  if (isCurrentChannel) {
    return (
      <CurrentChannelUserProfile sender={sender} profile={profile} channel={channel} onCopy={onCopy} onSeek={onSeek} />
    );
  }

  return (
    <div className="zenx-search-timeline">
      <div className="zenx-search-user">
        <SubscriberBadgeProvider badges={[]} includeSprites={false}>
          <UserProfileCard sender={sender} resolvedSender={sender} profile={profile} channel={channel} />
        </SubscriberBadgeProvider>
        <div className="user-messages">
          <span className="muted-text">
            Message history is only available when looking up users in the current channel.
          </span>
        </div>
      </div>
    </div>
  );
}
