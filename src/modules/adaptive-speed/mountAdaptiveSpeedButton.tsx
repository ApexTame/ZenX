import { createRoot } from 'react-dom/client';
import { getKickRoute } from '~/common/playback';
import AdaptiveSpeedButton from '~/modules/adaptive-speed/AdaptiveSpeedButton';

export function mountAdaptiveSpeedButton(pageDocument: Document): () => void {
  let root: ReturnType<typeof createRoot> | null = null;
  let animationFrame = 0;

  const unmount = (): void => {
    root?.unmount();
    pageDocument.getElementById('zenx-adaptive-speed-root')?.remove();
    root = null;
  };
  const mount = (): void => {
    animationFrame = 0;
    const route = getKickRoute(location.pathname, location.search);
    if (route.kind !== 'channel') {
      unmount();
      return;
    }

    const pictureButton = pageDocument.querySelector<HTMLElement>('[data-testid="video-player-pip"]');
    const parent = pictureButton?.parentElement;
    if (!pictureButton || !parent) return;

    const existing = pageDocument.getElementById('zenx-adaptive-speed-root');
    if (existing?.parentElement === parent) {
      const audioButton = pageDocument.getElementById('zenx-audio-compressor-root');
      const followingButton = audioButton?.parentElement === parent ? audioButton : pictureButton;
      if (existing.nextElementSibling !== followingButton) parent.insertBefore(existing, followingButton);
      return;
    }

    unmount();
    existing?.remove();
    const buttonRoot = pageDocument.createElement('span');
    buttonRoot.id = 'zenx-adaptive-speed-root';
    const audioButton = pageDocument.getElementById('zenx-audio-compressor-root');
    parent.insertBefore(buttonRoot, audioButton?.parentElement === parent ? audioButton : pictureButton);
    root = createRoot(buttonRoot);
    root.render(<AdaptiveSpeedButton />);
  };
  const scheduleMount = (): void => {
    if (!animationFrame) animationFrame = requestAnimationFrame(mount);
  };

  mount();
  const observer = new MutationObserver(scheduleMount);
  observer.observe(pageDocument.documentElement, { childList: true, subtree: true });

  return (): void => {
    observer.disconnect();
    if (animationFrame) cancelAnimationFrame(animationFrame);
    unmount();
  };
}
