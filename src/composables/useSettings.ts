import { useSyncExternalStore } from 'react';
import { closeSettings, getSettingsOpen, openSettings, subscribeSettings } from '~/store/settings';

interface SettingsState {
  open: boolean;
  openSettings: () => void;
  closeSettings: () => void;
}

export function useSettings(): SettingsState {
  const open = useSyncExternalStore(subscribeSettings, getSettingsOpen, getSettingsOpen);
  return { open, openSettings, closeSettings };
}
