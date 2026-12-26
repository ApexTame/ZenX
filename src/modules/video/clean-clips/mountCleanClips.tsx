import { getKickRoute } from '~/common/kickRoute';
import { asRecord } from '~/common/objects';
import type { MountedComponent } from '~/modules/mountComponent';
import { mountComponent } from '~/modules/mountComponent';
import type { ReactFiber } from '~/composables/UseReactHook';
import {
  findFiberParent,
  findReactComponent,
  getReactRoot,
  patchReactRenderer,
  watchReactComponents,
} from '~/composables/UseReactHook';
import { createObjectId } from '~/composables/usePlayerHost';
import CleanClipDownload from '~/modules/video/clean-clips/components/CleanClipDownload';

interface DownloadClipPayload {
  id: string;
}

interface DownloadClipModalState {
  open: boolean;
  payload: DownloadClipPayload | null;
  setOpen: (payload: DownloadClipPayload | null) => void;
}

interface DownloadClipModalStore {
  getState: () => DownloadClipModalState;
  subscribe: (listener: (state: DownloadClipModalState) => void) => () => void;
}

function asDownloadClipState(value: unknown): DownloadClipModalState | null {
  const state = asRecord(value);
  if (
    !state ||
    typeof state.open !== 'boolean' ||
    typeof state.setOpen !== 'function' ||
    !('payload' in state) ||
    Object.keys(state).length !== 3
  ) {
    return null;
  }
  return state as unknown as DownloadClipModalState;
}

function asDownloadClipStore(value: unknown): DownloadClipModalStore | null {
  const store = asRecord(value);
  if (!store || typeof store.getState !== 'function' || typeof store.subscribe !== 'function') return null;
  return asDownloadClipState((store.getState as () => unknown)()) ? (store as unknown as DownloadClipModalStore) : null;
}

function getActiveClipId(state: DownloadClipModalState | null): string {
  if (!state?.open) return '';
  const id = asRecord(state.payload)?.id;
  // Other Kick dialogs can use the same open/payload/setOpen store shape.
  return typeof id === 'string' && /^clip_[a-z\d]+$/iu.test(id.trim()) ? id.trim() : '';
}

const checkedModalHosts = new WeakMap<object, boolean>();

function isNativeModalHost(fiber: ReactFiber<Record<string, unknown>>, patchedRenderers: WeakSet<object>): boolean {
  if (typeof fiber.type !== 'function') return false;
  if (patchedRenderers.has(fiber.type)) return true;
  if (fiber.memoizedProps && 'clipId' in fiber.memoizedProps) return false;
  const cached = checkedModalHosts.get(fiber.type);
  if (cached !== undefined) return cached;
  let matched = false;
  try {
    matched = Function.prototype.toString.call(fiber.type).includes('useDownloadClipModalStore');
  } catch {
    // Ignore functions whose toString() throws.
  }
  checkedModalHosts.set(fiber.type, matched);
  return matched;
}

function attachClipModalStore(
  store: DownloadClipModalStore,
  pageDocument: Document,
  openClips: Map<DownloadClipModalStore, string>,
): () => void {
  let mount: MountedComponent | null = null;

  const unmountModal = (): void => {
    mount?.unmount();
    mount = null;
    openClips.delete(store);
  };

  const sync = (state: DownloadClipModalState | null): void => {
    const clipId = getActiveClipId(state);
    if (!clipId) {
      unmountModal();
      return;
    }
    if (clipId === openClips.get(store)) return;
    unmountModal();
    const target = pageDocument.body;
    if (!target) return;
    const close = (): void => {
      const current = asDownloadClipState(store.getState());
      if (current && openClips.get(store) === clipId && getActiveClipId(current) === clipId) current.setOpen(null);
    };
    mount = mountComponent(
      target,
      <CleanClipDownload key={clipId} clipId={clipId} pageDocument={pageDocument} onClose={close} />,
    );
    openClips.set(store, clipId);
  };

  sync(asDownloadClipState(store.getState()));
  const unsubscribe = store.subscribe((state) => sync(asDownloadClipState(state)));

  return (): void => {
    unsubscribe();
    unmountModal();
  };
}

export function mountCleanClips(pageDocument: Document = document): () => void {
  const stores = new WeakMap<object, { store: DownloadClipModalStore; users: number; dispose: () => void }>();
  const storeId = createObjectId();
  const openClips = new Map<DownloadClipModalStore, string>();
  const patchedRenderers = new WeakSet<object>();

  const retainStore = (store: DownloadClipModalStore): (() => void) => {
    let entry = stores.get(store);
    if (!entry) {
      entry = { store, users: 0, dispose: attachClipModalStore(store, pageDocument, openClips) };
      stores.set(store, entry);
    }
    entry.users += 1;
    let released = false;
    return (): void => {
      if (released) return;
      released = true;
      entry.users -= 1;
      if (entry.users > 0) return;
      stores.delete(store);
      entry.dispose();
    };
  };

  const initialStore = asDownloadClipStore(
    findReactComponent<Record<string, unknown>>(
      (fiber) =>
        typeof fiber.type === 'object' &&
        fiber.type !== null &&
        fiber.memoizedProps?.value != null &&
        asDownloadClipStore(fiber.memoizedProps.value) !== null,
      getReactRoot(pageDocument),
    )?.memoizedProps?.value,
  );
  let releaseInitial = initialStore ? retainStore(initialStore) : null;

  const stopStoreWatch = watchReactComponents<Record<string, unknown>, DownloadClipModalStore>({
    document: pageDocument,
    filter: 'provider',
    identify: (fiber) => {
      const store = asDownloadClipStore(fiber.memoizedProps?.value);
      return store ? { key: `kick-download-clip-store:${storeId(store)}`, data: store } : null;
    },
    hook: (_fiber, store) => retainStore(store),
    afterSync: () => {
      releaseInitial?.();
      releaseInitial = null;
    },
  });

  // Suppress Kick's native watermarked download dialog while keeping its React hooks intact.
  const stopModalPatch = watchReactComponents<Record<string, unknown>, DownloadClipModalStore>({
    document: pageDocument,
    filter: 'function',
    enabled: () =>
      openClips.size > 0 ||
      pageDocument.location.pathname.endsWith('/clips') ||
      getKickRoute(pageDocument.location.pathname, pageDocument.location.search, pageDocument.location.hostname)
        .kind === 'clip',
    identify: (fiber) => {
      if (!isNativeModalHost(fiber, patchedRenderers)) return null;
      const provider = findFiberParent<{ value?: object }>(
        fiber.return,
        (parent) => Boolean(parent.memoizedProps?.value && stores.has(parent.memoizedProps.value)),
        80,
      );
      const value = provider?.memoizedProps?.value;
      const store = value && stores.get(value)?.store;
      return store ? { key: `kick-download-clip-modal-host:${storeId(store)}`, data: store } : null;
    },
    hook: (fiber, store) => {
      const restoreRenderer = patchReactRenderer(
        fiber,
        (original) =>
          function zenxCleanClipModal(this: unknown, props): unknown {
            const native = original.call(this, props);
            const clipId = openClips.get(store);
            if (!clipId || clipId !== getActiveClipId(asDownloadClipState(store.getState()))) return native;
            const nativeId = asRecord(asRecord(native)?.props)?.clipId;
            return nativeId === undefined || nativeId === clipId ? null : native;
          },
      );
      const wrapped = typeof fiber.type === 'function' ? fiber.type : null;
      if (wrapped) patchedRenderers.add(wrapped);
      const current = asDownloadClipState(store.getState());
      if (current?.payload && openClips.get(store) === getActiveClipId(current)) {
        current.setOpen({ ...current.payload });
      }
      return (): void => {
        if (wrapped) patchedRenderers.delete(wrapped);
        restoreRenderer();
      };
    },
  });

  return (): void => {
    stopModalPatch();
    for (const [store, clipId] of openClips) {
      try {
        const current = asDownloadClipState(store.getState());
        if (current && getActiveClipId(current) === clipId) current.setOpen(null);
      } catch {
        // A detached provider must not prevent the remaining dialogs and transfers from unmounting.
      }
    }
    stopStoreWatch();
    releaseInitial?.();
    releaseInitial = null;
  };
}
