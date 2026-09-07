import { getKickRoute } from '~/common/kickRoute';
import { mountModuleControl } from '~/modules/mountModuleControl';
import VodDownloaderButton from '~/modules/vod-downloader/VodDownloaderButton';

export function mountVodDownloader(pageDocument: Document = document): () => void {
  return mountModuleControl(pageDocument, {
    id: 'zenx-vod-downloader-root',
    getAnchor: (): HTMLElement | null => {
      const route = getKickRoute(pageDocument.location.pathname, pageDocument.location.search);
      if (route.kind !== 'vod') return null;
      const giftButton = pageDocument.querySelector<HTMLElement>('[data-testid="gift-sub-button"]');
      const subscribeButton = pageDocument.querySelector<HTMLElement>('[data-testid="sub-button"]');
      return giftButton?.parentElement && giftButton.parentElement === subscribeButton?.parentElement
        ? subscribeButton
        : null;
    },
    render: () => <VodDownloaderButton />,
  });
}
