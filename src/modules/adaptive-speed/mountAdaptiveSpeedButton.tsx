import { getKickRoute } from '~/common/kickRoute';
import { mountControl } from '~/modules/mountComponent';
import AdaptiveSpeedButton from '~/modules/adaptive-speed/components/AdaptiveSpeedButton';

export function mountAdaptiveSpeedButton(pageDocument: Document): () => void {
  const visible = (): boolean => {
    const { pathname, search, hostname } = pageDocument.location;
    return getKickRoute(pathname, search, hostname).kind === 'channel';
  };
  return mountControl(pageDocument, {
    target: 'player',
    id: 'adaptive-speed',
    order: 30,
    visible,
    content: (host): React.JSX.Element => <AdaptiveSpeedButton host={host} />,
  });
}
