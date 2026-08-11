import { createRoot } from 'react-dom/client';
import AudioCompressorButton from '~/modules/audio-compressor/AudioCompressorButton';

export function mountAudioCompressorButton(pageDocument: Document): () => void {
  let root: ReturnType<typeof createRoot> | null = null;
  let animationFrame = 0;

  const mount = (): void => {
    animationFrame = 0;
    const anchor = pageDocument.querySelector<HTMLElement>('[data-testid="video-player-pip"]');
    const parent = anchor?.parentElement;
    if (!anchor || !parent) return;

    const existing = pageDocument.getElementById('zenx-audio-compressor-root');
    if (existing?.parentElement === parent) {
      if (existing.nextElementSibling !== anchor) parent.insertBefore(existing, anchor);
      return;
    }

    root?.unmount();
    existing?.remove();

    const buttonRoot = pageDocument.createElement('span');
    buttonRoot.id = 'zenx-audio-compressor-root';
    parent.insertBefore(buttonRoot, anchor);
    root = createRoot(buttonRoot);
    root.render(<AudioCompressorButton />);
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
    root?.unmount();
    pageDocument.getElementById('zenx-audio-compressor-root')?.remove();
  };
}
