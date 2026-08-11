import { createRoot } from 'react-dom/client';
import KickAccentLogo from '~/modules/kick-accent-color/KickAccentLogo';

export function mountKickAccentLogo(pageDocument: Document): () => void {
  let nativeLogo: HTMLImageElement | null = null;
  let logoRoot: ReturnType<typeof createRoot> | null = null;
  let host: HTMLSpanElement | null = null;
  let animationFrame = 0;

  const unmount = (): void => {
    logoRoot?.unmount();
    host?.remove();
    nativeLogo?.style.removeProperty('display');
    logoRoot = null;
    host = null;
    nativeLogo = null;
  };
  const mount = (): void => {
    animationFrame = 0;
    const nextLogo = pageDocument.querySelector<HTMLImageElement>('nav a[title="Home"] img');

    if (!nextLogo) {
      if (host && !host.isConnected) unmount();
      return;
    }
    if (nextLogo === nativeLogo && host?.isConnected) return;

    unmount();
    nativeLogo = nextLogo;
    nativeLogo.style.setProperty('display', 'none', 'important');
    host = pageDocument.createElement('span');
    host.className = 'zenx-kick-accent-logo';
    nativeLogo.before(host);
    logoRoot = createRoot(host);
    logoRoot.render(<KickAccentLogo />);
  };
  const schedule = (): void => {
    if (!animationFrame) animationFrame = requestAnimationFrame(mount);
  };

  mount();
  const observer = new MutationObserver(schedule);
  observer.observe(pageDocument.documentElement, { childList: true, subtree: true });

  return (): void => {
    observer.disconnect();
    if (animationFrame) cancelAnimationFrame(animationFrame);
    unmount();
  };
}
