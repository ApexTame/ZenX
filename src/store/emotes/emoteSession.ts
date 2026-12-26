import { mergeEmotes } from '~/common/emotes';
import { getChannel } from '~/lib/Kick/getChannel';
import { getKickEmotes } from '~/lib/Kick/getEmotes';
import { watchNativeEmotes } from '~/lib/Kick/nativeEmotes';
import { getSevenTvChannelEmotes, getSevenTvGlobalEmotes } from '~/lib/seventv/getEmotes';
import { connectSeventvEmoteUpdates } from '~/lib/seventv/SeventvEvents';
import { cacheEmotes, getCachedEmotes, readCachedEmotes } from './emoteCache';
import { applySeventvEmoteUpdate, publishEmoteUpdate, setLoadedEmotes } from './emoteStore';
import type { ChatEmote, EmoteLoadResult, SeventvEmoteUpdate } from '~/types/emotes';
import { log } from '~/lib/logger';

const refreshInterval = 5 * 60_000;
const requestTimeout = 12_000;
type Source = 'kick-global' | 'kick-channel' | 'seventv-global' | 'seventv-channel';
const sourceOrder: Source[] = ['kick-global', 'kick-channel', 'seventv-global', 'seventv-channel'];

function resolveAvatarUrl(value: string | null | undefined): string | undefined {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return undefined;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) return `https://kick.com${trimmed}`;
  return trimmed;
}

interface RetryState {
  key: string;
  retryAt: number;
  failures: number;
}

interface Resource extends RetryState {
  data?: EmoteLoadResult;
  updatedAt: number;
  revision: number;
  request?: Promise<void>;
  refetchAfterRequest?: boolean;
}

function createSession(channelSlug: string, host: HTMLElement, initialUserId: number | null) {
  const controller = new AbortController();
  const { signal } = controller;
  const resources = new Map<Source, Resource>(
    sourceOrder.map((source) => [
      source,
      {
        key: source.endsWith('global') ? source : `${source}:${channelSlug}`,
        updatedAt: 0,
        retryAt: 0,
        failures: 0,
        revision: 0,
      },
    ]),
  );
  let userId = initialUserId;
  let channelAvatarUrl: string | undefined;
  let nativeLoaded = false;
  let nativeRevision = 0;
  let kickRequest: Promise<void> | undefined;
  const channelMetadata = { key: `kick-metadata:${channelSlug}`, retryAt: 0, failures: 0 };
  let channelRequest: Promise<void> | undefined;
  let pending = 0;
  let readingCache = true;
  let awaitingFallback = true;
  let refreshTimer = 0;
  let socketSetId: string | null = null;
  let stopSocket: (() => void) | undefined;
  let liveChanges: SeventvEmoteUpdate[] | null = null;

  const getKickChannelAvatar = (): string | undefined =>
    channelAvatarUrl ??
    resources.get('kick-channel')!.data?.emotes.find((emote) => emote.scope === 'channel' && emote.avatarUrl)
      ?.avatarUrl;

  const setChannelAvatar = (value: string | null | undefined): void => {
    const resolved = resolveAvatarUrl(value);
    if (!resolved || resolved === channelAvatarUrl) return;
    channelAvatarUrl = resolved;
    publish();
  };

  const publish = (): void => {
    if (signal.aborted) return;
    const kickAvatar = getKickChannelAvatar();
    const emotes = mergeEmotes(
      ...sourceOrder.map((source) => {
        const list = resources.get(source)!.data?.emotes ?? [];
        if (source !== 'seventv-channel' || !kickAvatar) return list;
        return list.map((emote) =>
          emote.scope === 'channel' && emote.avatarUrl !== kickAvatar ? { ...emote, avatarUrl: kickAvatar } : emote,
        );
      }),
    );
    const loading = readingCache || pending > 0 || (awaitingFallback && navigator.onLine !== false);
    setLoadedEmotes(channelSlug, emotes, !emotes.length && loading);
  };
  const publishIfEmpty = (): void => {
    if (!sourceOrder.some((source) => resources.get(source)!.data?.emotes.length)) publish();
  };
  const beginRequest = (): void => {
    if (++pending === 1) publishIfEmpty();
  };
  const cache = (source: Source): void => {
    const resource = resources.get(source)!;
    if (resource.data) cacheEmotes(resource.key, resource.data, resource.updatedAt);
  };
  const commit = (source: Source, data: EmoteLoadResult): void => {
    const resource = resources.get(source)!;
    resource.data = data;
    resource.updatedAt = Date.now();
    resource.retryAt = resource.updatedAt + refreshInterval;
    resource.failures = 0;
    resource.revision++;
    cache(source);
    publish();
  };
  const fail = (resource: RetryState, error: unknown): void => {
    if (signal.aborted) return;
    resource.failures++;
    resource.retryAt = Date.now() + Math.min(5_000 * 2 ** Math.min(resource.failures - 1, 4), 60_000);
    if (resource.failures === 1)
      log.warn(`Emote refresh failed for ${resource.key}; keeping cached emotes (site/kick)`, error);
  };
  const schedule = (): void => {
    window.clearTimeout(refreshTimer);
    refreshTimer = 0;
    if (signal.aborted || host.ownerDocument.hidden || navigator.onLine === false) return;
    const deadlines = [...resources.entries()]
      .filter(([source]) => !(nativeLoaded && source.startsWith('kick')))
      .map(([, resource]) => resource.retryAt || Date.now() + refreshInterval);
    // Native Kick queries share their own requests and entitlements.
    if (nativeLoaded) deadlines.push(resources.get('kick-channel')!.retryAt);
    if (channelMetadata.retryAt && !channelRequest && (!userId || !getKickChannelAvatar())) {
      deadlines.push(channelMetadata.retryAt);
    }
    refreshTimer = window.setTimeout(() => refresh(false), Math.max(1_000, Math.min(...deadlines) - Date.now()));
  };
  const synchronizeSocket = (): void => {
    const data = resources.get('seventv-channel')!.data;
    const setId = data?.seventvSetId ?? null;
    if (setId === socketSetId || signal.aborted || navigator.onLine === false) return;
    stopSocket?.();
    socketSetId = setId;
    if (!setId) return;
    const emote = data?.emotes[0];
    const avatarUrl = getKickChannelAvatar() ?? emote?.avatarUrl;
    stopSocket = connectSeventvEmoteUpdates({
      channelSlug,
      setId,
      setName: emote?.setName ?? `${channelSlug} 7TV Emotes`,
      ...(avatarUrl ? { avatarUrl } : {}),
      onUpdates: (updates) => {
        if (signal.aborted || socketSetId !== setId) return;
        const resource = resources.get('seventv-channel')!;
        if (!resource.data) return;
        if (liveChanges) liveChanges.push(...updates);
        commit('seventv-channel', {
          ...resource.data,
          emotes: updates.reduce(applySeventvEmoteUpdate, resource.data.emotes),
        });
        updates.forEach(publishEmoteUpdate);
      },
      onReconnect: () => {
        if (!signal.aborted) requestSevenTv('seventv-channel', true);
      },
      onInvalidate: () => {
        if (!signal.aborted) requestSevenTv('seventv-channel', true);
      },
    });
  };
  const requestSevenTv = (source: 'seventv-global' | 'seventv-channel', force = false): Promise<void> => {
    if (signal.aborted || navigator.onLine === false) return Promise.resolve();
    const resource = resources.get(source)!;
    if (resource.request) {
      if (force) resource.refetchAfterRequest = true;
      return resource.request;
    }
    if ((source === 'seventv-channel' && !userId) || (!force && resource.retryAt > Date.now()))
      return Promise.resolve();
    const effectiveSignal = AbortSignal.any([signal, AbortSignal.timeout(requestTimeout)]);
    const requestedUserId = userId;
    if (source === 'seventv-channel') liveChanges = [];
    beginRequest();
    resource.request = (
      source === 'seventv-global'
        ? getSevenTvGlobalEmotes(effectiveSignal)
        : getSevenTvChannelEmotes(channelSlug, requestedUserId!, effectiveSignal)
    )
      .then((data) => {
        if (signal.aborted) return;
        if (source === 'seventv-channel') {
          // REST snapshots must not roll back changes received while a request was in flight.
          if (data.seventvSetId === socketSetId && liveChanges) {
            data = { ...data, emotes: liveChanges.reduce(applySeventvEmoteUpdate, data.emotes) };
          }
        }
        commit(source, data);
        if (source === 'seventv-channel') synchronizeSocket();
      })
      .catch((error: unknown) => fail(resource, error))
      .finally(() => {
        pending--;
        resource.request = undefined;
        if (source === 'seventv-channel') liveChanges = null;
        publish();
        schedule();
        if (resource.refetchAfterRequest && !signal.aborted) {
          resource.refetchAfterRequest = false;
          requestSevenTv(source, true);
        }
      });
    return resource.request;
  };
  const resolveChannel = (): void => {
    if (channelRequest || signal.aborted || navigator.onLine === false || channelMetadata.retryAt > Date.now()) return;
    if (userId && getKickChannelAvatar()) return;
    beginRequest();
    channelRequest = getChannel(channelSlug, AbortSignal.any([signal, AbortSignal.timeout(requestTimeout)]))
      .then((channel) => {
        if (signal.aborted) return;
        channelMetadata.retryAt = Date.now() + refreshInterval;
        channelMetadata.failures = 0;
        setChannelAvatar(channel.user?.profile_pic);
        setUserId(channel.user_id);
      })
      .catch((error: unknown) => fail(channelMetadata, error))
      .finally(() => {
        pending--;
        channelRequest = undefined;
        publish();
        schedule();
      });
  };
  const requestKick = (force = false): void => {
    if (nativeLoaded || kickRequest || signal.aborted || navigator.onLine === false) return;
    const global = resources.get('kick-global')!;
    const channel = resources.get('kick-channel')!;
    if (!force && Math.min(global.retryAt, channel.retryAt) > Date.now()) return;
    const revision = nativeRevision;
    awaitingFallback = false;
    beginRequest();
    kickRequest = getKickEmotes(
      { channelSlug, fallbackScope: 'channel', canUseSubscriberOnly: false },
      AbortSignal.any([signal, AbortSignal.timeout(requestTimeout)]),
    )
      .then((result) => {
        if (signal.aborted || nativeRevision !== revision) return;
        if (result.globalEmotes) commit('kick-global', { emotes: result.globalEmotes, seventvSetId: null });
        else fail(global, new Error('Kick global emotes unavailable.'));
        if (result.channelEmotes) commit('kick-channel', { emotes: result.channelEmotes, seventvSetId: null });
        else fail(channel, new Error('Kick channel emotes unavailable.'));
      })
      .catch((error: unknown) => {
        if (nativeRevision !== revision) return;
        fail(global, error);
        fail(channel, error);
      })
      .finally(() => {
        pending--;
        kickRequest = undefined;
        // The native input arrived and disappeared while this obsolete fallback was in flight.
        if (!nativeLoaded && nativeRevision !== revision) requestKick(true);
        publish();
        schedule();
      });
  };
  const setUserId = (next: number | null, avatarUrl?: string): void => {
    if (avatarUrl && !signal.aborted) setChannelAvatar(avatarUrl);
    if (!next || signal.aborted) return;
    userId = next;
    requestSevenTv('seventv-channel');
  };
  const native = watchNativeEmotes(
    host,
    channelSlug,
    (emotes: ChatEmote[]) => {
      if (signal.aborted) return;
      nativeLoaded = true;
      awaitingFallback = false;
      nativeRevision++;
      commit('kick-global', { emotes: emotes.filter((emote) => emote.scope === 'global'), seventvSetId: null });
      commit('kick-channel', { emotes: emotes.filter((emote) => emote.scope !== 'global'), seventvSetId: null });
      schedule();
    },
    setUserId,
    () => {
      if (signal.aborted) return;
      nativeLoaded = false;
      // A removed native input can also mean viewer access changed.
      const channel = resources.get('kick-channel')!;
      channel.retryAt = 0;
      const cached = getCachedEmotes(channel.key);
      if (cached) {
        channel.data = cached;
        publish();
      }
      requestKick(true);
    },
  );
  const refresh = (force: boolean): void => {
    if (signal.aborted || host.ownerDocument.hidden || navigator.onLine === false) {
      schedule();
      return;
    }
    if (nativeLoaded && (force || resources.get('kick-channel')!.retryAt <= Date.now())) {
      resources.get('kick-channel')!.retryAt = Date.now() + refreshInterval;
      native.refresh().then((available) => {
        if (!available && !signal.aborted) {
          nativeLoaded = false;
          requestKick(true);
        }
      });
    } else requestKick(force);
    resolveChannel();
    synchronizeSocket();
    requestSevenTv('seventv-global', force);
    requestSevenTv('seventv-channel', force);
    schedule();
  };
  const onVisible = (): void => refresh(false);
  const onOnline = (): void => refresh(true);
  const onOffline = (): void => {
    schedule();
    publishIfEmpty();
  };
  host.ownerDocument.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);

  for (const resource of resources.values()) {
    const cached = getCachedEmotes(resource.key);
    if (cached) {
      resource.data = cached;
      resource.updatedAt = cached.updatedAt;
      resource.retryAt = cached.updatedAt + refreshInterval;
    }
  }
  publish();
  Promise.all(
    [...resources.entries()].map(async ([source, resource]) => {
      const revision = resource.revision;
      const cached = await readCachedEmotes(resource.key);
      if (signal.aborted || resource.revision !== revision || !cached) return;
      resource.data = cached;
      resource.updatedAt = cached.updatedAt;
      resource.retryAt =
        source.endsWith('channel') || source.startsWith('kick') ? 0 : cached.updatedAt + refreshInterval;
      publish();
      if (source === 'seventv-channel') synchronizeSocket();
    }),
  ).then(() => {
    if (signal.aborted) return;
    requestSevenTv('seventv-global');
    requestSevenTv('seventv-channel');
    readingCache = false;
    publish();
    schedule();
  });
  // Give already-running native queries time to hydrate before using the fallback.
  const fallbackTimer = window.setTimeout(() => {
    resolveChannel();
    requestKick();
  }, 1_500);
  return {
    channelSlug,
    host,
    references: 0,
    setUserId,
    stop: (): void => {
      controller.abort();
      window.clearTimeout(refreshTimer);
      window.clearTimeout(fallbackTimer);
      stopSocket?.();
      native.stop();
      host.ownerDocument.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    },
  };
}

let active: ReturnType<typeof createSession> | undefined;

export function retainChannelEmotes(channelSlug: string, host: HTMLElement, userId: number | null): () => void {
  if (!active || active.channelSlug !== channelSlug || active.host !== host) {
    active?.stop();
    active = createSession(channelSlug, host, userId);
  } else active.setUserId(userId);
  const session = active;
  session.references++;
  return (): void => {
    session.references--;
    queueMicrotask(() => {
      if (session.references > 0) return;
      session.stop();
      if (active === session) {
        active = undefined;
        setLoadedEmotes('', [], false);
      }
    });
  };
}
