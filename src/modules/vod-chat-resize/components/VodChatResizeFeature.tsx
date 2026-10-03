import { ComponentPortal } from '~/modules/mountComponent';
import { useChatWidth } from '~/modules/vod-chat-resize/useChatWidth';
import { VodChatResizeHandle } from '~/modules/vod-chat-resize/components/VodChatResizeHandle';

export function VodChatResize({ enabled }: { enabled: boolean }) {
  const handle = useChatWidth(enabled);
  return handle?.chat.parentElement ? (
    <ComponentPortal target={handle.chat.parentElement} before={handle.chat}>
      <VodChatResizeHandle {...handle} />
    </ComponentPortal>
  ) : null;
}
