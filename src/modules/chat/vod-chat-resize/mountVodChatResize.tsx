import { mountComponent } from '~/modules/mountComponent';
import { VodChatResize } from '~/modules/chat/vod-chat-resize/components/VodChatResizeFeature';

export function mountVodChatResize(resizeEnabled: boolean): () => void {
  return mountComponent(document.body, <VodChatResize enabled={resizeEnabled} />).unmount;
}
