import { memo } from 'react';
import type { KickChatSender } from '~/types/chat';
import type { MouseEventHandler } from 'react';
import { Badges } from '~/app/chat/badges/Badges';
import { useChatDisplay, useChatInteractions } from '~/app/chat/ChatContext';
import { useSevenTvCosmetics, useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';

interface ChatUserProps {
  sender: KickChatSender;
  onUsernameContextMenu?: MouseEventHandler<HTMLButtonElement>;
}

export const ChatUser = memo(function ChatUser({ sender, onUsernameContextMenu }: ChatUserProps): React.JSX.Element {
  const { onUserClick } = useChatInteractions();
  const { usernamePaints, sevenTvBadges } = useChatDisplay();
  const resolved = Number.isSafeInteger(sender.id) && sender.id > 0;
  const cosmetics = useSevenTvCosmetics(sender.id, usernamePaints || sevenTvBadges);
  const usernameStyle = useSevenTvUsernameStyle(sender, usernamePaints ? cosmetics : null);
  const sevenTvBadge = sevenTvBadges ? (cosmetics?.badge ?? null) : null;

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
});
