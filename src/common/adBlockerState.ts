const AdBlockerStateKey = 'zenx-ad-blocker-enabled';

export function readAdBlockerState(storage: Storage): boolean {
  try {
    return storage.getItem(AdBlockerStateKey) === 'true';
  } catch {
    return false;
  }
}

export function writeAdBlockerState(storage: Storage, enabled: boolean): void {
  try {
    storage.setItem(AdBlockerStateKey, String(enabled));
  } catch {
    // Ad blocking continues with the current session state when site storage is unavailable.
  }
}
