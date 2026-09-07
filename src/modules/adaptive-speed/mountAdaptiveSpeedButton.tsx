import { getKickRoute } from '~/common/kickRoute';
import { mountModuleControl } from '~/modules/mountModuleControl';
import AdaptiveSpeedButton from '~/modules/adaptive-speed/AdaptiveSpeedButton';

export function mountAdaptiveSpeedButton(pageDocument: Document): () => void {
  return mountModuleControl(pageDocument, {
    id: 'zenx-adaptive-speed-root',
    getAnchor: (): HTMLElement | null => {
      const route = getKickRoute(pageDocument.location.pathname, pageDocument.location.search);
      if (route.kind !== 'channel') return null;
      const pictureButton = pageDocument.querySelector<HTMLElement>('[data-testid="video-player-pip"]');
      const audioButton = pageDocument.getElementById('zenx-audio-compressor-root');
      return audioButton?.parentElement === pictureButton?.parentElement ? audioButton : pictureButton;
    },
    render: () => <AdaptiveSpeedButton />,
  });
}
