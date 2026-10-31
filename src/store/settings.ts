type SettingsListener = () => void;

interface SettingsStore {
  open: boolean;
  hasOpened: boolean;
  listeners: Set<SettingsListener>;
}

type SettingsGlobal = typeof globalThis & {
  __zenxSettingsStore?: SettingsStore;
};

const settingsGlobal = globalThis as SettingsGlobal;
const settingsStore = settingsGlobal.__zenxSettingsStore ?? {
  open: false,
  hasOpened: false,
  listeners: new Set<SettingsListener>(),
};

settingsGlobal.__zenxSettingsStore = settingsStore;

function notifyListeners(): void {
  settingsStore.listeners.forEach((listener) => listener());
}

export function getSettingsOpen(): boolean {
  return settingsStore.open;
}

export function hasOpenedSettings(): boolean {
  return settingsStore.hasOpened;
}

export function openSettings(): void {
  if (settingsStore.open) return;
  settingsStore.open = true;
  settingsStore.hasOpened = true;
  notifyListeners();
}

export function closeSettings(): void {
  if (!settingsStore.open) return;
  settingsStore.open = false;
  notifyListeners();
}

export function subscribeSettings(listener: SettingsListener): () => void {
  settingsStore.listeners.add(listener);
  return (): void => {
    settingsStore.listeners.delete(listener);
  };
}
