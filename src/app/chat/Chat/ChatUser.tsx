import type { KickChatSender } from '~/types/chat';
import { Badges } from '~/app/chat/badges/Badges';
import { useChatInteractions } from '~/app/chat/ChatContext';
import { useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';

export function ChatUser({ sender }: { sender: KickChatSender }): React.JSX.Element {
  const { onUserClick } = useChatInteractions();
  const usernameStyle = useSevenTvUsernameStyle(sender);

  return (
    <span className="zenx-chat-user">
      <Badges sender={sender} />
      <button
        className="zenx-chat-user-username"
        style={usernameStyle}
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
}
