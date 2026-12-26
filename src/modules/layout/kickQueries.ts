import { findReactComponent, watchReactComponents } from '~/composables/UseReactHook';
import { createObjectId, hasMethods } from '~/composables/usePlayerHost';

export interface KickQuery {
  queryKey: readonly unknown[];
  state: { data: unknown; dataUpdatedAt?: number };
  setData?: (data: unknown, options?: { updatedAt?: number }) => unknown;
}

interface KickQueryCacheEvent {
  type: string;
  query?: KickQuery;
  action?: { type: string; manual?: boolean };
}

interface KickQueryCache {
  getAll: () => KickQuery[];
  subscribe: (listener: (event: KickQueryCacheEvent) => void) => () => void;
}

export interface KickQueryClient {
  getQueryCache: () => KickQueryCache;
}

export function watchQueryClients<Client extends KickQueryClient>(
  methods: ['getQueryCache', ...(keyof Client & string)[]],
  attach: (client: Client) => () => void,
): () => void {
  const clients = new WeakMap<Client, { users: number; dispose: () => void }>();
  const clientId = createObjectId();
  const isClient = (value: unknown): value is Client =>
    hasMethods<Client>(value, methods) && hasMethods<KickQueryCache>(value.getQueryCache(), ['getAll', 'subscribe']);

  const retain = (client: Client): (() => void) => {
    let entry = clients.get(client);
    if (!entry) {
      entry = { users: 0, dispose: attach(client) };
      clients.set(client, entry);
    }
    entry.users += 1;
    let released = false;
    return (): void => {
      if (released) return;
      released = true;
      entry.users -= 1;
      if (entry.users > 0) return;
      clients.delete(client);
      entry.dispose();
    };
  };

  // Attach on hydrated pages immediately, then let the first provider scan take over ownership.
  const initial = findReactComponent<{ value?: unknown }>(
    (fiber) => typeof fiber.type === 'object' && fiber.type !== null && isClient(fiber.memoizedProps?.value),
  )?.memoizedProps?.value;
  let releaseInitial = isClient(initial) ? retain(initial) : null;

  const stopWatching = watchReactComponents<{ value?: unknown }, Client>({
    filter: 'provider',
    identify: (fiber) => {
      const client = fiber.memoizedProps?.value;
      return isClient(client) ? { key: String(clientId(client)), data: client } : null;
    },
    hook: (_fiber, client) => retain(client),
    afterSync: () => {
      releaseInitial?.();
      releaseInitial = null;
    },
  });

  return (): void => {
    stopWatching();
    releaseInitial?.();
  };
}
