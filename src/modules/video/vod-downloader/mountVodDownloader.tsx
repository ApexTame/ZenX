import { getKickRoute } from '~/common/kickRoute';
import { mountControl } from '~/modules/mountComponent';
import VodDownloaderButton from '~/modules/video/vod-downloader/components/VodDownloaderButton';

export function mountVodDownloader(pageDocument: Document = document): () => void {
  return mountControl(pageDocument, {
    id: 'vod-downloader',
    target: 'channel',
    order: 0,
    visible: (): boolean => {
      const route = getKickRoute(pageDocument.location.pathname, pageDocument.location.search);
      return route.kind === 'vod';
    },
    content: (host) => <VodDownloaderButton host={host} />,
  });
}
