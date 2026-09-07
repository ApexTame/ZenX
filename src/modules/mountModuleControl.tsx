import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

interface ModuleControlOptions {
  id: string;
  getAnchor: () => HTMLElement | null;
  render: () => ReactNode;
}

export function mountModuleControl(pageDocument: Document, options: ModuleControlOptions): () => void {
  let host: HTMLSpanElement | null = null;
  let root: Root | null = null;
  let frame = 0;
  let stopped = false;

  const unmount = (): void => {
    root?.unmount();
    host?.remove();
    root = null;
    host = null;
  };

  const synchronize = (): void => {
    frame = 0;
    if (stopped) return;
    const anchor = options.getAnchor();
    const parent = anchor?.parentElement;
    if (!anchor?.isConnected || !parent) {
      unmount();
      return;
    }
    if (host?.parentElement !== parent) {
      unmount();
      pageDocument.getElementById(options.id)?.remove();
      host = pageDocument.createElement('span');
      host.id = options.id;
      parent.insertBefore(host, anchor);
      root = createRoot(host);
      root.render(options.render());
    } else if (host.nextElementSibling !== anchor) {
      parent.insertBefore(host, anchor);
    }
  };

  const schedule = (): void => {
    if (!stopped && !frame) frame = requestAnimationFrame(synchronize);
  };
  const observer = new MutationObserver(schedule);
  observer.observe(pageDocument.documentElement, { childList: true, subtree: true });
  synchronize();

  return (): void => {
    if (stopped) return;
    stopped = true;
    observer.disconnect();
    if (frame) cancelAnimationFrame(frame);
    unmount();
  };
}
