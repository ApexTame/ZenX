import { asRecord } from '~/common/objects';
import { findFiberParent } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';

export interface NativeSidebarStore {
  getState: () => { state: string; toggleSidebar: () => void };
  subscribe: (listener: () => void) => () => void;
}

export function findNativeSidebarStore(fiber: ReactFiber): NativeSidebarStore | null {
  const provider = findFiberParent<{ value?: unknown }>(
    fiber,
    (parent) => {
      const store = asRecord(parent.memoizedProps?.value);
      if (typeof store?.getState !== 'function' || typeof store.subscribe !== 'function') return false;
      const state = asRecord(store.getState());
      return typeof state?.state === 'string' && typeof state.toggleSidebar === 'function';
    },
    60,
  );
  return (provider?.memoizedProps?.value as NativeSidebarStore | undefined) ?? null;
}
