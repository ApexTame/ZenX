import { memo } from 'react';
import type { KickChatSender } from '~/types/chat';
import type { MouseEventHandler } from 'react';
import { Badges } from '~/app/chat/badges/Badges';
import { useChatInteractions, useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { useSevenTvCosmetics, useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';

interface ChatUserProps {
  sender: KickChatSender;
  onUsernameContextMenu?: MouseEventHandler<HTMLButtonElement>;
}

interface ChatUserInnerProps extends ChatUserProps {
  paintsEnabled: boolean;
  badgesEnabled: boolean;
}

function ChatUserInner({
  sender,
  onUsernameContextMenu,
  paintsEnabled,
  badgesEnabled,
}: ChatUserInnerProps): React.JSX.Element {
  const { onUserClick } = useChatInteractions();
  const resolved = Number.isSafeInteger(sender.id) && sender.id > 0;
  const cosmetics = useSevenTvCosmetics(sender.id, paintsEnabled || badgesEnabled);
  const usernameStyle = useSevenTvUsernameStyle(sender, paintsEnabled, paintsEnabled ? cosmetics : null);
  const sevenTvBadge = badgesEnabled ? (cosmetics?.badge ?? null) : null;

  return (
    <span className="zenx-chat-user">
      <Badges sender={sender} sevenTvBadge={sevenTvBadge} />
      <button
        type="button"
        className="zenx-chat-user-username"
        disabled={!resolved}
        style={usernameStyle}
        onContextMenu={onUsernameContextMenu}
        onPointerDown={(event) => {
          if (!resolved || event.button !== 0) return;
          event.stopPropagation();
          onUserClick({ sender, x: event.clientX, y: event.clientY });
        }}
        onKeyDown={(event) => {
          if (!resolved || (event.key !== 'Enter' && event.key !== ' ')) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          onUserClick({ sender, x: bounds.left, y: bounds.bottom });
        }}
      >
        {sender.username}
      </button>
      <span className="zenx-chat-message-separator">:</span>
    </span>
  );
}

function StandaloneChatUser(props: ChatUserProps): React.JSX.Element {
  const paintsEnabled = useToggleSetting('username-paints', true);
  const badgesEnabled = useToggleSetting('seven-tv-badges', true);
  return <ChatUserInner {...props} paintsEnabled={paintsEnabled} badgesEnabled={badgesEnabled} />;
}

export const ChatUser = memo(function ChatUser(props: ChatUserProps): React.JSX.Element {
  const display = useOptionalChatDisplay();
  if (display) {
    return <ChatUserInner {...props} paintsEnabled={display.usernamePaints} badgesEnabled={display.sevenTvBadges} />;
  }
  return <StandaloneChatUser {...props} />;
});
