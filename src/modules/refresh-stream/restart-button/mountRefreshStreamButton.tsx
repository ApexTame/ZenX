import { getKickRoute } from '~/common/kickRoute';
import { mountControl } from '~/modules/mountComponent';
import RefreshStreamButton from '~/modules/refresh-stream/restart-button/components/RefreshStreamButton';
import '~/assets/Scss/modules/refresh-stream.scss';

export function mountRefreshStreamButton(pageDocument: Document = document): () => void {
  const lifetime = new AbortController();
  const unmount = mountControl(pageDocument, {
    id: 'refresh-stream',
    target: 'player',
    order: 10,
    visible: () =>
      getKickRoute(pageDocument.location.pathname, pageDocument.location.search, pageDocument.location.hostname)
        .kind === 'channel',
    content: (host) => <RefreshStreamButton host={host} signal={lifetime.signal} />,
  });
  return (): void => {
    lifetime.abort();
    unmount();
  };
}
