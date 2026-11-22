import { useSyncExternalStore } from 'react';
import type { SidebarTab } from '~/modules/layout/sidebars/sidebar-following-tools/components/NativeSidebarTabs';

const listeners = new Set<() => void>();
let preferences = { tab: 'online' as SidebarTab, ascending: false, searching: false };

function update(next: Partial<typeof preferences>): void {
  if (Object.entries(next).every(([key, value]) => preferences[key as keyof typeof preferences] === value)) return;
  preferences = { ...preferences, ...next };
  listeners.forEach((notify) => notify());
}

export function setSidebarTab(tab: SidebarTab): void {
  update({ tab });
}

export function toggleSidebarSort(): void {
  update({ ascending: !preferences.ascending });
}

export function setSidebarSearchActive(searching: boolean): void {
  update({ searching });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

export function useSidebarPreferences() {
  return useSyncExternalStore(
    subscribe,
    () => preferences,
    () => preferences,
  );
}
