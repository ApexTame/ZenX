import { getKickRoute } from '~/common/kickRoute';
import { mountControl } from '~/modules/mountComponent';
import AdaptiveSpeedButton from '~/modules/adaptive-speed/AdaptiveSpeedButton';

export function mountAdaptiveSpeedButton(pageDocument: Document): () => void {
  return mountControl(pageDocument, {
    id: 'adaptive-speed',
    target: 'player',
    order: 30,
    visible: (): boolean => {
      const route = getKickRoute(pageDocument.location.pathname, pageDocument.location.search);
      return route.kind === 'channel';
    },
    content: <AdaptiveSpeedButton />,
  });
}
