import { getChannelLastLiveTime } from '~/lib/Kick/getVideo';

interface LastLiveRequest {
  controller: AbortController;
  promise: Promise<void>;
  consumers: number;
}

const times = new Map<string, number | null>();
const requests = new Map<string, LastLiveRequest>();

export function readLastLiveTimes(channelSlugs: string[]): Map<string, number | null> {
  return new Map(channelSlugs.filter((slug) => times.has(slug)).map((slug) => [slug, times.get(slug)!]));
}

export function invalidateLastLiveTime(channelSlug: string): void {
  requests.get(channelSlug)?.controller.abort();
  requests.delete(channelSlug);
  times.delete(channelSlug);
}

async function loadLastLiveTime(channelSlug: string, signal: AbortSignal): Promise<void> {
  if (signal.aborted || times.has(channelSlug)) return;
  let request = requests.get(channelSlug);
  if (!request) {
    const controller = new AbortController();
    const promise = getChannelLastLiveTime(
      channelSlug,
      AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
    )
      .then((timestamp) => {
        if (!controller.signal.aborted) times.set(channelSlug, timestamp);
      })
      .catch(() => undefined)
      .finally(() => {
        if (requests.get(channelSlug)?.controller === controller) requests.delete(channelSlug);
      });
    request = { controller, promise, consumers: 0 };
    requests.set(channelSlug, request);
  }

  request.consumers++;
  let released = false;
  const release = (): void => {
    if (released) return;
    released = true;
    if (--request.consumers) return;
    queueMicrotask(() => {
      if (request.consumers) return;
      request.controller.abort();
      if (requests.get(channelSlug) === request) requests.delete(channelSlug);
    });
  };
  signal.addEventListener('abort', release, { once: true });
  try {
    await request.promise;
  } finally {
    signal.removeEventListener('abort', release);
    release();
  }
}

export async function loadLastLiveTimes(
  channelSlugs: string[],
  signal: AbortSignal,
  visibleCount: number,
  onVisibleReady: (times: Map<string, number | null>) => void,
): Promise<Map<string, number | null>> {
  const load = async (slugs: string[]): Promise<void> => {
    const pending = slugs.values();
    const worker = async (): Promise<void> => {
      for (const slug of pending) {
        if (signal.aborted) return;
        await loadLastLiveTime(slug, signal);
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, slugs.length) }, worker));
  };
  await load(channelSlugs.slice(0, visibleCount));
  if (signal.aborted) return new Map();
  onVisibleReady(readLastLiveTimes(channelSlugs));
  await load(channelSlugs.slice(visibleCount));
  return readLastLiveTimes(channelSlugs);
}
