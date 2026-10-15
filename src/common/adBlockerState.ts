const settingKey = 'zenx-ad-blocker-enabled';

export function readAdBlockerState(storage: Storage): boolean {
  try {
    return storage.getItem(settingKey) === String(true);
  } catch {
    return false;
  }
}

export function writeAdBlockerState(storage: Storage, enabled: boolean): void {
  try {
    storage.setItem(settingKey, String(enabled));
  } catch {
    // Site storage is optional; the active controller still owns the current setting.
  }
}
