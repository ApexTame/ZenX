import { asRecord, readString } from '~/common/objects';
import { getChatHostFiber } from '~/common/chat/chatHost';
import { watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { canUseKickSubscriberEmotes, parseKickSets } from '~/lib/Kick/getEmotes';
import { log } from '~/lib/logger';
import type { ChatEmote } from '~/types/emotes';

interface NativeQueryResult {
  data?: unknown;
  isSuccess?: boolean;
}

interface NativeQueryObserver {
  getCurrentQuery: () => { queryKey?: unknown };
  getCurrentResult: () => NativeQueryResult;
  subscribe: (listener: (result: NativeQueryResult) => void) => () => void;
  refetch: () => Promise<unknown>;
}

type NativeQueries = Partial<Record<'emotes' | 'access' | 'channel', NativeQueryObserver>>;

function readQueries(input: ReactFiber, channelSlug: string): NativeQueries {
  const queries: NativeQueries = {};
  for (let fiber: ReactFiber | null = input, depth = 0; fiber && depth < 80; fiber = fiber.return, depth++) {
    for (let hook = fiber.memoizedState; hook; hook = hook.next) {
      const candidate = asRecord(hook.memoizedState);
      if (
        typeof candidate?.getCurrentQuery !== 'function' ||
        typeof candidate.getCurrentResult !== 'function' ||
        typeof candidate.subscribe !== 'function' ||
        typeof candidate.refetch !== 'function'
      )
        continue;
      const observer = candidate as unknown as NativeQueryObserver;
      const key = observer.getCurrentQuery().queryKey;
      if (!Array.isArray(key) || key[2] !== channelSlug) continue;
      if (key[0] === 'Emote' && key[1] === 'channelEmotes') queries.emotes ??= observer;
      if (key[0] === 'Channel' && key[1] === 'me') queries.access ??= observer;
      if (key[0] === 'Channel' && key[1] === 'info') queries.channel ??= observer;
    }
  }
  return queries;
}

export function watchNativeEmotes(
  host: HTMLElement,
  channelSlug: string,
  onEmotes: (emotes: ChatEmote[]) => void,
  onChannel: (userId: number, avatarUrl?: string) => void,
  onUnavailable: () => void,
): { refresh: () => Promise<boolean>; stop: () => void } {
  const ids = new WeakMap<object, number>();
  let nextId = 0;
  let current: NativeQueries = {};
  const refresh = async (): Promise<boolean> => {
    await Promise.allSettled(Object.values(current).map((observer) => observer.refetch()));
    return current.emotes?.getCurrentResult().isSuccess === true;
  };
  const stop = watchReactComponents<Record<string, unknown>, NativeQueries>({
    document: host.ownerDocument,
    filter: 'host',
    hostTestId: 'chat-input',
    identify: (fiber) => {
      if (fiber.memoizedProps?.['data-testid'] !== 'chat-input') return null;
      const chat = getChatHostFiber(host)?.stateNode;
      if (
        !(chat instanceof HTMLElement) ||
        !(fiber.stateNode instanceof HTMLElement) ||
        !chat.contains(fiber.stateNode)
      )
        return null;
      const queries = readQueries(fiber, channelSlug);
      if (!Object.keys(queries).length) return null;
      const key = Object.values(queries)
        .map((observer) => {
          if (!ids.has(observer)) ids.set(observer, ++nextId);
          return ids.get(observer);
        })
        .join(':');
      return { key, data: queries };
    },
    hook: (_fiber, queries) => {
      let ready = false;
      let stopped = false;
      let rawEmotes: unknown;
      let rawAccess: unknown;
      let rawChannel: unknown;
      const publish = (): void => {
        if (stopped) return;
        const channel = asRecord(rawChannel);
        const user = asRecord(channel?.user);
        const userId = channel?.user_id ?? user?.id;
        const avatarUrl = readString(user, 'profile_pic') ?? undefined;
        if (typeof userId === 'number') onChannel(userId, avatarUrl);
        if (!Array.isArray(rawEmotes)) return;
        onEmotes(
          parseKickSets(rawEmotes, {
            channelSlug,
            fallbackScope: 'channel',
            canUseSubscriberOnly: canUseKickSubscriberEmotes(rawAccess),
            ...(typeof channel?.id === 'number' ? { channelId: channel.id } : {}),
            ...(typeof userId === 'number' ? { channelUserId: userId } : {}),
            ...(avatarUrl ? { fallbackAvatarUrl: avatarUrl } : {}),
          }),
        );
      };
      const unsubscribers: (() => void)[] = [];
      const dispose = (): void => {
        stopped = true;
        for (const unsubscribe of unsubscribers) {
          try {
            unsubscribe();
          } catch (error) {
            log.warn('Could not unsubscribe from a native emote query', error);
          }
        }
        if (current === queries) {
          current = {};
          onUnavailable();
        }
      };
      try {
        for (const [kind, observer] of Object.entries(queries)) {
          const update = (result: NativeQueryResult): void => {
            if (stopped || !result.isSuccess) return;
            if (
              (kind === 'emotes' && rawEmotes === result.data) ||
              (kind === 'access' && rawAccess === result.data) ||
              (kind === 'channel' && rawChannel === result.data)
            )
              return;
            if (kind === 'emotes') rawEmotes = result.data;
            if (kind === 'access') rawAccess = result.data;
            if (kind === 'channel') rawChannel = result.data;
            if (ready) publish();
          };
          unsubscribers.push(observer.subscribe(update));
          update(observer.getCurrentResult());
        }
        current = queries;
        ready = true;
        publish();
        return dispose;
      } catch (error) {
        dispose();
        throw error;
      }
    },
  });
  return { refresh, stop };
}
