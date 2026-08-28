import { createRoot } from 'react-dom/client';
import { FavoriteQuickEmotes } from '~/modules/favorite-quick-emotes/FavoriteQuickEmotes';

export function mountFavoriteQuickEmotes(): () => void {
  let mountedInput: HTMLElement | null = null;
  let mountedHost: HTMLElement | null = null;
  let mountedInputArea: Element | null = null;
  let mountPoint: HTMLDivElement | null = null;
  let root: ReturnType<typeof createRoot> | null = null;

  const clearMount = (): void => {
    root?.unmount();
    root = null;
    mountPoint?.remove();
    mountPoint = null;
    mountedHost?.classList.remove('zenx-favorite-quick-emotes-host');
    mountedHost = null;
    mountedInputArea = null;
    mountedInput = null;
  };

  const mount = (): void => {
    const input = document.querySelector<HTMLElement>('#chat-input-wrapper');
    const footer = input?.closest<HTMLElement>('#chatroom-footer');
    const host = footer?.querySelector<HTMLElement>(':scope > div:has(#chat-input-wrapper)');
    const inputArea = input && host ? Array.from(host.children).find((child) => child.contains(input)) : null;
    if (!input || !host || !inputArea) {
      if (mountedInput) clearMount();
      return;
    }
    if (
      input === mountedInput &&
      host === mountedHost &&
      inputArea === mountedInputArea &&
      mountPoint?.parentElement === host &&
      mountPoint.nextElementSibling === inputArea &&
      host.classList.contains('zenx-favorite-quick-emotes-host')
    ) {
      return;
    }

    clearMount();
    const container = document.createElement('div');
    container.className = 'zenx-favorite-quick-emotes-root';
    host.classList.add('zenx-favorite-quick-emotes-host');
    host.insertBefore(container, inputArea);
    mountedInput = input;
    mountedHost = host;
    mountedInputArea = inputArea;
    mountPoint = container;
    root = createRoot(container);
    root.render(<FavoriteQuickEmotes />);
  };

  mount();
  const observer = new MutationObserver(mount);
  observer.observe(document.documentElement, { childList: true, subtree: true });

  return (): void => {
    observer.disconnect();
    clearMount();
  };
}
