import { asRecord } from '~/common/objects';
import { createProviderSubscriptions } from '~/composables/providerSubscriptions';
import { findReactComponent, getReactRoot, watchReactComponents } from '~/composables/UseReactHook';
import { createObjectId } from '~/composables/usePlayerHost';

interface MatureContentState {
  showMatureContent: boolean;
  setShowMatureContent: (show: boolean) => void;
}

interface MatureContentStore {
  getState: () => MatureContentState;
  subscribe: (listener: (state: MatureContentState) => void) => () => void;
}

function asMatureContentState(value: unknown): MatureContentState | null {
  const state = asRecord(value);
  if (!state || typeof state.showMatureContent !== 'boolean' || typeof state.setShowMatureContent !== 'function') {
    return null;
  }
  return state as unknown as MatureContentState;
}

function asMatureContentStore(value: unknown): MatureContentStore | null {
  const store = asRecord(value);
  if (!store || typeof store.getState !== 'function' || typeof store.subscribe !== 'function') {
    return null;
  }
  return asMatureContentState((store.getState as () => unknown)()) ? (store as unknown as MatureContentStore) : null;
}

function attachMatureContentStore(store: MatureContentStore): () => void {
  const initialState = asMatureContentState(store.getState());
  const initiallyAllowed = initialState?.showMatureContent === true;
  let syncing = false;

  const allow = (state: MatureContentState | null): void => {
    if (!state || state.showMatureContent || syncing) return;
    syncing = true;
    try {
      state.setShowMatureContent(true);
    } finally {
      syncing = false;
    }
  };

  allow(initialState);
  const unsubscribe = store.subscribe((state) => allow(asMatureContentState(state)));

  return (): void => {
    unsubscribe();
    if (initiallyAllowed) return;
    const current = asMatureContentState(store.getState());
    if (current?.showMatureContent) current.setShowMatureContent(false);
  };
}

export function startSkipMatureWarning(pageDocument: Document = document): () => void {
  const { retain } = createProviderSubscriptions(attachMatureContentStore);
  const id = createObjectId();

  const initialStore = asMatureContentStore(
    findReactComponent<Record<string, unknown>>(
      (fiber) =>
        typeof fiber.type === 'object' &&
        fiber.type !== null &&
        asMatureContentStore(fiber.memoizedProps?.value) !== null,
      getReactRoot(pageDocument),
    )?.memoizedProps?.value,
  );
  let releaseInitial = initialStore ? retain(initialStore) : null;

  const stopWatching = watchReactComponents<Record<string, unknown>, MatureContentStore>({
    document: pageDocument,
    filter: 'provider',
    identify: (fiber) => {
      const store = asMatureContentStore(fiber.memoizedProps?.value);
      return store ? { key: `kick-mature-content-store:${id(store)}`, data: store } : null;
    },
    hook: (_fiber, store) => retain(store),
    afterSync: () => {
      releaseInitial?.();
      releaseInitial = null;
    },
  });

  return (): void => {
    stopWatching();
    releaseInitial?.();
    releaseInitial = null;
  };
}
