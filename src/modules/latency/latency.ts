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

  const live = [...player.querySelectorAll<HTMLElement>('span')].find(
    (element) => element.textContent?.trim().toLocaleUpperCase() === 'LIVE',
  );
  const parent = live?.parentElement;
  if (!live || !parent) return null;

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
  const dot = pageDocument.createElement('span');
  const label = pageDocument.createElement('span');
  root.append(dot, label);
  let hiddenChatTitle: HTMLElement | null = null;

  const remove = (): void => {
    root.remove();
    hiddenChatTitle?.classList.remove('zenx-latency-hidden');
    hiddenChatTitle = null;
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
      root.className = 'zenx-latency zenx-latency-chat';
      if (root.parentElement !== parent) parent.append(root);
      return true;
    }

    hiddenChatTitle?.classList.remove('zenx-latency-hidden');
    hiddenChatTitle = null;
    const position = findPlayerPosition(pageDocument);
    if (!position) return false;

    root.className = 'zenx-latency zenx-latency-player';
    if (root.parentElement !== position.parent || position.time?.nextElementSibling !== root) {
      if (position.time) position.time.insertAdjacentElement('afterend', root);
      else position.parent.prepend(root);
    }
    return true;
  };

  const update = (): void => {
    if (!mount()) return;
    const video = findLiveVideo(pageDocument);
    const latency = video ? readLatency(video) : null;
    root.hidden = latency === null;
    if (latency === null) return;

    const tone = getLatencyTone(latency);
    root.classList.toggle('zenx-latency-good', tone === 'good');
    root.classList.toggle('zenx-latency-bad', tone === 'bad');
    const text = `Latency: ${formatLatency(latency)}`;
    if (label.textContent !== text) label.textContent = text;
    root.title = `${text} behind the live stream`;
  };

  update();
  const interval = pageWindow.setInterval(update, LatencyUpdateInterval);
  pageWindow.addEventListener('popstate', update);

  return (): void => {
    pageWindow.clearInterval(interval);
    pageWindow.removeEventListener('popstate', update);
    remove();
  };
}
