import { createRoot } from 'react-dom/client';
import KickAccentLogo from '~/modules/kick-accent-color/KickAccentLogo';

const activeMounts = new WeakMap<Document, () => void>();

export function mountKickAccentLogo(pageDocument: Document): () => void {
  const activeMount = activeMounts.get(pageDocument);
  if (activeMount) return activeMount;

  const logos = new Map<HTMLImageElement, { host: HTMLSpanElement; cleanup: () => void }>();
  let animationFrame = 0;
  let stopped = false;

  const mount = (): void => {
    animationFrame = 0;
    for (const [image, logo] of logos) {
      if (image.isConnected && logo.host.isConnected) continue;
      logo.cleanup();
      logos.delete(image);
    }

    const images = pageDocument.querySelectorAll<HTMLImageElement>(
      'nav img[src="https://static.kick.com/kick-logo.svg"]',
    );
    for (const image of images) {
      if (logos.has(image)) continue;
      const display = image.style.getPropertyValue('display');
      const priority = image.style.getPropertyPriority('display');
      const host = pageDocument.createElement('span');
      host.className = 'zenx-kick-accent-logo';
      image.style.setProperty('display', 'none', 'important');
      image.before(host);
      const root = createRoot(host);
      root.render(<KickAccentLogo />);
      logos.set(image, {
        host,
        cleanup: (): void => {
          root.unmount();
          host.remove();
          if (display) image.style.setProperty('display', display, priority);
          else image.style.removeProperty('display');
        },
      });
    }
  };
  const schedule = (): void => {
    if (!animationFrame) animationFrame = requestAnimationFrame(mount);
  };

  mount();
  const observer = new MutationObserver(schedule);
  observer.observe(pageDocument.body ?? pageDocument.documentElement, { childList: true, subtree: true });

  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    if (activeMounts.get(pageDocument) === stop) activeMounts.delete(pageDocument);
    observer.disconnect();
    if (animationFrame) cancelAnimationFrame(animationFrame);
    logos.forEach((logo) => logo.cleanup());
    logos.clear();
  };
  activeMounts.set(pageDocument, stop);
  return stop;
}
