import { createRoot } from 'react-dom/client';
import KickAccentLogo from '~/modules/kick-accent-color/KickAccentLogo';

const activeMounts = new WeakMap<Document, () => void>();

export function mountKickAccentLogo(pageDocument: Document): () => void {
  const activeMount = activeMounts.get(pageDocument);
  if (activeMount) return activeMount;

  let nativeLogo: HTMLImageElement | null = null;
  let logoRoot: ReturnType<typeof createRoot> | null = null;
  let host: HTMLSpanElement | null = null;
  let animationFrame = 0;
  let stopped = false;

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
  observer.observe(pageDocument.body ?? pageDocument.documentElement, { childList: true, subtree: true });

  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    if (activeMounts.get(pageDocument) === stop) activeMounts.delete(pageDocument);
    observer.disconnect();
    if (animationFrame) cancelAnimationFrame(animationFrame);
    unmount();
  };
  activeMounts.set(pageDocument, stop);
  return stop;
}
