import { getKickRoute } from '~/common/kickRoute';
import { mountControl } from '~/modules/mountComponent';
import RefreshStreamButton from '~/modules/refresh-stream/components/RefreshStreamButton';
import '~/assets/Scss/modules/refresh-stream.scss';

export function mountRefreshStreamButton(pageDocument: Document = document): () => void {
  return mountControl(pageDocument, {
    id: 'refresh-stream',
    target: 'player',
    order: 10,
    visible: () =>
      getKickRoute(pageDocument.location.pathname, pageDocument.location.search, pageDocument.location.hostname)
        .kind === 'channel',
    content: (host) => <RefreshStreamButton host={host} />,
  });
}
