export interface MentionTitleFlasher {
  flash: (username: string) => void;
  stop: () => void;
  destroy: () => void;
}

const FlashInterval = 800;
const FlashDuration = 30_000;

export function createMentionTitleFlasher(pageDocument: Document = document): MentionTitleFlasher {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) {
    return { flash: (): void => undefined, stop: (): void => undefined, destroy: (): void => undefined };
  }

  let baseTitle = pageDocument.title;
  let alertTitle = '';
  let showingAlert = false;
  let interval: number | null = null;
  let timeout: number | null = null;

  const clearTimers = (): void => {
    if (interval !== null) pageWindow.clearInterval(interval);
    if (timeout !== null) pageWindow.clearTimeout(timeout);
    interval = null;
    timeout = null;
  };
  const stop = (): void => {
    clearTimers();
    if (showingAlert && pageDocument.title === alertTitle) pageDocument.title = baseTitle;
    showingAlert = false;
  };
  const handleAttention = (): void => {
    if (!pageDocument.hidden || pageDocument.hasFocus()) stop();
  };
  const titleObserver = new pageWindow.MutationObserver((): void => {
    if (interval === null || pageDocument.title === alertTitle || pageDocument.title === baseTitle) return;
    baseTitle = pageDocument.title;
  });
  const titleElement = pageDocument.querySelector('title');
  if (titleElement) titleObserver.observe(titleElement, { childList: true, characterData: true, subtree: true });
  pageDocument.addEventListener('visibilitychange', handleAttention);
  pageWindow.addEventListener('focus', handleAttention);
  pageWindow.addEventListener('pagehide', stop);

  return {
    flash: (username): void => {
      if (!pageDocument.hidden && pageDocument.hasFocus()) return;
      if (interval === null) baseTitle = pageDocument.title;
      else clearTimers();

      alertTitle = `@${username} mentioned you`;
      showingAlert = true;
      pageDocument.title = alertTitle;
      interval = pageWindow.setInterval((): void => {
        showingAlert = !showingAlert;
        pageDocument.title = showingAlert ? alertTitle : baseTitle;
      }, FlashInterval);
      timeout = pageWindow.setTimeout(stop, FlashDuration);
    },
    stop,
    destroy: (): void => {
      stop();
      titleObserver.disconnect();
      pageDocument.removeEventListener('visibilitychange', handleAttention);
      pageWindow.removeEventListener('focus', handleAttention);
      pageWindow.removeEventListener('pagehide', stop);
    },
  };
}
