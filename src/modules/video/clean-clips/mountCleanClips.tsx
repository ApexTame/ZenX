import { getKickRoute } from '~/common/kickRoute';
import { asRecord } from '~/common/objects';
import type { MountedComponent } from '~/modules/mountComponent';
import { mountComponent } from '~/modules/mountComponent';
import type { ReactFiber } from '~/composables/UseReactHook';
import { findReactComponent, getReactRoot, patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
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
  return typeof id === 'string' && id.trim() ? id.trim() : '';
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
  onOpenChange: (open: boolean) => void,
): () => void {
  let mount: MountedComponent | null = null;
  let activeClipId = '';
  let isOpen = false;

  const setOpenState = (next: boolean): void => {
    if (isOpen === next) return;
    isOpen = next;
    onOpenChange(next);
  };

  const close = (): void => {
    const current = asDownloadClipState(store.getState());
    if (current?.open) current.setOpen(null);
  };

  const unmountModal = (): void => {
    mount?.unmount();
    mount = null;
    activeClipId = '';
    setOpenState(false);
  };

  const sync = (state: DownloadClipModalState | null): void => {
    const clipId = getActiveClipId(state);
    if (!clipId) {
      unmountModal();
      return;
    }
    if (clipId === activeClipId && mount) return;
    unmountModal();
    const target = pageDocument.body;
    if (!target) return;
    activeClipId = clipId;
    setOpenState(true);
    mount = mountComponent(
      target,
      <CleanClipDownload key={clipId} clipId={clipId} pageDocument={pageDocument} onClose={close} />,
    );
  };

  sync(asDownloadClipState(store.getState()));
  const unsubscribe = store.subscribe((state) => sync(asDownloadClipState(state)));

  return (): void => {
    unsubscribe();
    unmountModal();
  };
}

export function mountCleanClips(pageDocument: Document = document): () => void {
  const stores = new WeakMap<DownloadClipModalStore, { users: number; dispose: () => void }>();
  const patchedRenderers = new WeakSet<object>();
  let activeStore: DownloadClipModalStore | null = null;
  let openClipModals = 0;

  const onOpenChange = (open: boolean): void => {
    openClipModals = Math.max(0, openClipModals + (open ? 1 : -1));
  };

  const retainStore = (store: DownloadClipModalStore): (() => void) => {
    activeStore = store;
    let entry = stores.get(store);
    if (!entry) {
      entry = { users: 0, dispose: attachClipModalStore(store, pageDocument, onOpenChange) };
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
      if (activeStore === store) activeStore = null;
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
  const releaseInitial = initialStore ? retainStore(initialStore) : null;

  const stopStoreWatch = watchReactComponents<Record<string, unknown>, DownloadClipModalStore>({
    document: pageDocument,
    filter: 'provider',
    identify: (fiber) => {
      const store = asDownloadClipStore(fiber.memoizedProps?.value);
      return store ? { key: 'kick-download-clip-store', data: store } : null;
    },
    hook: (_fiber, store) => retainStore(store),
  });

  // Suppress Kick's native watermarked download dialog while keeping its React hooks intact.
  const stopModalPatch = watchReactComponents<Record<string, unknown>, null>({
    document: pageDocument,
    filter: 'function',
    enabled: () =>
      openClipModals > 0 ||
      pageDocument.location.pathname.endsWith('/clips') ||
      getKickRoute(pageDocument.location.pathname, pageDocument.location.search, pageDocument.location.hostname)
        .kind === 'clip',
    identify: (fiber) =>
      isNativeModalHost(fiber, patchedRenderers) ? { key: 'kick-download-clip-modal-host', data: null } : null,
    hook: (fiber) => {
      const restoreRenderer = patchReactRenderer(
        fiber,
        (original) =>
          function zenxCleanClipModal(this: unknown, props): null {
            original.call(this, props);
            return null;
          },
      );
      const wrapped = typeof fiber.type === 'function' ? fiber.type : null;
      if (wrapped) patchedRenderers.add(wrapped);
      const current = activeStore ? asDownloadClipState(activeStore.getState()) : null;
      if (current?.open && current.payload) current.setOpen({ ...current.payload });
      return (): void => {
        if (wrapped) patchedRenderers.delete(wrapped);
        restoreRenderer();
      };
    },
  });

  return (): void => {
    stopModalPatch();
    stopStoreWatch();
    releaseInitial?.();
  };
}
