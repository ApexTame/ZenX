import { getKickRoute } from '~/common/playback';

export type LatencyPlacement = 'player' | 'chat';
export type LatencyTone = 'good' | 'bad';

const badLatencyThreshold = 3;
export const LatencyUpdateInterval = 1_000;

function findLiveVideo(pageDocument: Document): HTMLVideoElement | null {
  const player = pageDocument.querySelector<HTMLVideoElement>('#video-player');
  if (player?.isConnected) return player;

  return [...pageDocument.querySelectorAll<HTMLVideoElement>('video')].reduce<HTMLVideoElement | null>(
    (largest, video) => {
      if (!video.isConnected) return largest;
      if (!largest) return video;
      return video.clientWidth * video.clientHeight > largest.clientWidth * largest.clientHeight ? video : largest;
    },
    null,
  );
}

function readLatency(video: HTMLVideoElement): number | null {
  if (!video.buffered.length) return null;

  try {
    const latency = video.buffered.end(video.buffered.length - 1) - video.currentTime;
    return Number.isFinite(latency) ? Math.max(0, latency) : null;
  } catch {
    return null;
  }
}

function findPlayerPosition(pageDocument: Document): { parent: HTMLElement; time: Element | null } | null {
  const video = findLiveVideo(pageDocument);
  const player = video?.closest<HTMLElement>('[data-theatre]');
  if (!player) return null;

  const progress = player.querySelector<HTMLElement>("[aria-label='Loaded progress']");
  const controls = progress?.parentElement?.parentElement;
  const parent = controls?.querySelector<HTMLElement>(':scope > .flex-row.gap-2');
  if (!parent) return null;

  const time =
    [...parent.children].find((element) => /^\d+(?::\d{2}){1,2}$/u.test(element.textContent?.trim() ?? '')) ?? null;
  return { parent, time };
}

function findChatTitle(pageDocument: Document): HTMLElement | null {
  const chat = pageDocument.querySelector<HTMLElement>('#chatroom-messages');
  const content = chat?.parentElement?.parentElement;
  const chatHeader = content?.previousElementSibling;
  if (!(chatHeader instanceof HTMLElement)) return null;

  const positionedTitle = chatHeader.querySelector<HTMLElement>('span.absolute');
  if (positionedTitle) return positionedTitle;

  return (
    [...chatHeader.querySelectorAll<HTMLElement>('span')].find((element) =>
      ['chat', 'chat replay'].includes(element.textContent?.trim().toLocaleLowerCase() ?? ''),
    ) ?? null
  );
}

export function formatLatency(seconds: number): string {
  return `${seconds.toFixed(2)}s`;
}

export function getLatencyTone(seconds: number): LatencyTone {
  return seconds >= badLatencyThreshold ? 'bad' : 'good';
}

export function startLatency(placement: LatencyPlacement, pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) return (): void => undefined;

  const root = pageDocument.createElement('span');
  const label = pageDocument.createElement('span');
  root.append(label);
  let hiddenChatTitle: HTMLElement | null = null;
  let hasLatency = false;
  let animationFrame = 0;

  const setChatTitleVisible = (visible: boolean): void => {
    hiddenChatTitle?.classList.toggle('zenx-latency-hidden', !visible);
  };

  const remove = (): void => {
    root.remove();
    hiddenChatTitle?.classList.remove('zenx-latency-hidden');
    hiddenChatTitle = null;
    hasLatency = false;
  };

  const mount = (): boolean => {
    const route = getKickRoute(pageWindow.location.pathname, pageWindow.location.search, pageWindow.location.hostname);
    if (route.kind !== 'channel') {
      remove();
      return false;
    }

    if (placement === 'chat') {
      const title = findChatTitle(pageDocument);
      const parent = title?.parentElement;
      if (!title || !parent) return false;

      if (hiddenChatTitle !== title) {
        hiddenChatTitle?.classList.remove('zenx-latency-hidden');
        hiddenChatTitle = title;
        title.classList.add('zenx-latency-hidden');
      }
      root.classList.add('zenx-latency', 'zenx-latency-chat');
      root.classList.remove('zenx-latency-player');
      if (root.parentElement !== parent) parent.append(root);
      return true;
    }

    hiddenChatTitle?.classList.remove('zenx-latency-hidden');
    hiddenChatTitle = null;
    const position = findPlayerPosition(pageDocument);
    if (!position) return false;

    root.classList.add('zenx-latency', 'zenx-latency-player');
    root.classList.remove('zenx-latency-chat');
    if (root.parentElement !== position.parent || position.time?.nextElementSibling !== root) {
      if (position.time) position.time.insertAdjacentElement('afterend', root);
      else position.parent.prepend(root);
    }
    return true;
  };

  const update = (): void => {
    if (!root.isConnected) return;
    const video = findLiveVideo(pageDocument);
    const latency = video ? readLatency(video) : null;
    const keepPausedLatency = Boolean(video?.paused && hasLatency);
    root.hidden = latency === null && !keepPausedLatency;
    setChatTitleVisible(root.hidden || placement !== 'chat');
    if (latency === null) return;

    hasLatency = true;
    const tone = getLatencyTone(latency);
    root.classList.toggle('zenx-latency-good', tone === 'good');
    root.classList.toggle('zenx-latency-bad', tone === 'bad');
    const text = `Latency: ${formatLatency(latency)}`;
    if (label.textContent !== text) label.textContent = text;
    root.title = `${text} behind the live stream`;
  };

  const mountCurrentTarget = (): void => {
    animationFrame = 0;
    const wasConnected = root.isConnected;
    if (mount() && !wasConnected && !hasLatency) update();
  };
  const scheduleMount = (): void => {
    if (!animationFrame) animationFrame = pageWindow.requestAnimationFrame(mountCurrentTarget);
  };

  mountCurrentTarget();
  const observer = new pageWindow.MutationObserver(scheduleMount);
  observer.observe(pageDocument.documentElement, { childList: true, subtree: true });
  const interval = pageWindow.setInterval(update, LatencyUpdateInterval);
  pageWindow.addEventListener('popstate', scheduleMount);

  return (): void => {
    observer.disconnect();
    if (animationFrame) pageWindow.cancelAnimationFrame(animationFrame);
    pageWindow.clearInterval(interval);
    pageWindow.removeEventListener('popstate', scheduleMount);
    remove();
  };
}
