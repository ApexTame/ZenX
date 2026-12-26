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
  let windowFocused = pageDocument.hasFocus();
  let showingAlert = false;
  let interval: number | null = null;
  let timeout: number | null = null;

  const clearTimers = (): void => {
    if (interval !== null) pageWindow.clearInterval(interval);
    if (timeout !== null) pageWindow.clearTimeout(timeout);
    interval = null;
    timeout = null;
  };
  const writeTitle = (title: string): void => {
    if (pageDocument.title !== title) pageDocument.title = title;
  };
  const stop = (): void => {
    clearTimers();
    if (showingAlert && pageDocument.title === alertTitle) writeTitle(baseTitle);
    showingAlert = false;
  };
  const handleVisibility = (): void => {
    if (!pageDocument.hidden && windowFocused) stop();
  };
  const handleFocus = (): void => {
    windowFocused = true;
    stop();
  };
  const handleBlur = (): void => {
    windowFocused = false;
  };
  pageDocument.addEventListener('visibilitychange', handleVisibility);
  pageWindow.addEventListener('focus', handleFocus);
  pageWindow.addEventListener('blur', handleBlur);
  pageWindow.addEventListener('pagehide', stop);

  return {
    flash: (username): void => {
      if (!pageDocument.hidden && windowFocused) return;
      if (!showingAlert || pageDocument.title !== alertTitle) baseTitle = pageDocument.title;
      clearTimers();

      alertTitle = `@${username} mentioned you`;
      showingAlert = true;
      writeTitle(alertTitle);
      interval = pageWindow.setInterval((): void => {
        if (pageDocument.title !== (showingAlert ? alertTitle : baseTitle)) {
          stop();
          return;
        }
        showingAlert = !showingAlert;
        writeTitle(showingAlert ? alertTitle : baseTitle);
      }, FlashInterval);
      timeout = pageWindow.setTimeout(stop, FlashDuration);
    },
    stop,
    destroy: (): void => {
      stop();
      pageDocument.removeEventListener('visibilitychange', handleVisibility);
      pageWindow.removeEventListener('focus', handleFocus);
      pageWindow.removeEventListener('blur', handleBlur);
      pageWindow.removeEventListener('pagehide', stop);
    },
  };
}
