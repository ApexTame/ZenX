import { useRef, useState } from 'react';
import { AdBlockerWarning, getAdBlockerPermissionRequest } from '~/modules/ad-blocker/adBlockerPermissions';

async function finishPermissionRequest(): Promise<boolean> {
  const response: unknown = await chrome.runtime.sendMessage({ type: 'ad-blocker-permission-result', granted: true });
  if (response && typeof response === 'object' && 'error' in response && typeof response.error === 'string') {
    throw new Error(response.error);
  }
  return Boolean(response && typeof response === 'object' && 'enabled' in response && response.enabled === true);
}

function closePermissionFrame(reloadTabs = false): void {
  if (window.parent === window) {
    if (!reloadTabs) {
      window.close();
      return;
    }

    void chrome.runtime.sendMessage({ type: 'ad-blocker-reload-tabs' }).finally(() => window.close());
    return;
  }

  window.parent.postMessage({ type: 'permission-close', reloadTabs }, '*');
}

export function useAdBlockerPermission() {
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const requestActive = useRef(false);

  const allow = async (): Promise<void> => {
    if (requestActive.current) return;
    requestActive.current = true;
    setError('');
    setPending(true);

    try {
      // Request directly from Continue so Firefox retains the user gesture.
      const granted = await chrome.permissions.request(getAdBlockerPermissionRequest());
      if (!granted) {
        closePermissionFrame();
        return;
      }

      const enabled = await finishPermissionRequest();
      if (enabled) {
        closePermissionFrame(true);
        return;
      }

      setError('ZenX could not enable AdBlocker. Try again.');
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : 'ZenX could not enable AdBlocker. Try again.');
    } finally {
      requestActive.current = false;
      setPending(false);
    }
  };

  const warning = error ? { ...AdBlockerWarning, note: `${AdBlockerWarning.note} ${error}` } : AdBlockerWarning;

  return { warning, pending, allow, cancel: (): void => closePermissionFrame() };
}
