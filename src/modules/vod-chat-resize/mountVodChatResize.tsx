import { mountComponent } from '~/modules/mountComponent';
import { VodChatResize } from '~/modules/vod-chat-resize/VodChatResizeFeature';

export function mountVodChatResize(resizeEnabled: boolean): () => void {
  return mountComponent(document.body, <VodChatResize enabled={resizeEnabled} />).unmount;
}
