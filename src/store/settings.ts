type SettingsListener = () => void;

let settingsOpen = false;
const listeners = new Set<SettingsListener>();

function notifyListeners(): void {
  listeners.forEach((listener) => listener());
}

export function getSettingsOpen(): boolean {
  return settingsOpen;
}

export function openSettings(): void {
  if (settingsOpen) return;
  settingsOpen = true;
  notifyListeners();
}

export function closeSettings(): void {
  if (!settingsOpen) return;
  settingsOpen = false;
  notifyListeners();
}

export function subscribeSettings(listener: SettingsListener): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}
