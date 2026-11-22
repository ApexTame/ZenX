import { memo } from 'react';
import type { KickChatSender } from '~/types/chat';
import type { MouseEventHandler } from 'react';
import { Badges } from '~/app/chat/badges/Badges';
import { useChatInteractions, useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { useSevenTvCosmetics, useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';
import { getChatFeature } from '~/store/chatFeatures';

interface ChatUserProps {
  sender: KickChatSender;
  onUsernameContextMenu?: MouseEventHandler<HTMLButtonElement>;
}

export const ChatUser = memo(function ChatUser({ sender, onUsernameContextMenu }: ChatUserProps): React.JSX.Element {
  const { onUserClick } = useChatInteractions();
  const display = useOptionalChatDisplay();
  const paintsEnabled = display ? display.sevenTvUsernamePaints : getChatFeature('sevenTvUsernamePaints');
  const badgesEnabled = display ? display.sevenTvBadges : getChatFeature('sevenTvBadges');
  const cosmetics = useSevenTvCosmetics(sender.id, paintsEnabled || badgesEnabled);
  const usernameStyle = useSevenTvUsernameStyle(sender, paintsEnabled, paintsEnabled ? cosmetics : null);
  const sevenTvBadge = badgesEnabled ? (cosmetics?.badge ?? null) : null;

  return (
    <span className="zenx-chat-user">
      <Badges sender={sender} sevenTvBadge={sevenTvBadge} />
      <button
        type="button"
        className="zenx-chat-user-username"
        style={usernameStyle}
        onContextMenu={onUsernameContextMenu}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.stopPropagation();
          onUserClick({ sender, x: event.clientX, y: event.clientY });
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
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
