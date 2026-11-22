import { ComponentPortal } from '~/modules/mountComponent';
import { useChatWidth } from '~/modules/chat/vod-chat-resize/useChatWidth';
import { VodChatResizeHandle } from '~/modules/chat/vod-chat-resize/components/VodChatResizeHandle';

export function VodChatResize({ enabled }: { enabled: boolean }) {
  const handle = useChatWidth(enabled);
  return handle?.chat.parentElement ? (
    <ComponentPortal target={handle.chat.parentElement} before={handle.chat}>
      <VodChatResizeHandle {...handle} />
    </ComponentPortal>
  ) : null;
}
