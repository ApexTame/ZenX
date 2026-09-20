import { useRef, useState } from 'react';
import { ModuleWarning } from '~/app/settings/components/UI/ModuleWarning';
import { requestAdBlockerPermission } from '~/modules/ad-blocker/adBlockerPermissions';
import { AdBlockerWarning } from '~/modules/ad-blocker/adBlockerWarning';

async function finishPermissionRequest(granted: boolean): Promise<boolean> {
  const response: unknown = await chrome.runtime.sendMessage({ type: 'ad-blocker-permission-result', granted });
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

export function AdBlockerPermission(): React.JSX.Element {
  const [failed, setFailed] = useState(false);
  const requestActive = useRef(false);

  const allow = async (): Promise<void> => {
    if (requestActive.current) return;
    requestActive.current = true;
    setFailed(false);

    try {
      const granted = await requestAdBlockerPermission();
      if (!granted) {
        closePermissionFrame();
        return;
      }

      const enabled = await finishPermissionRequest(true);
      if (enabled) {
        closePermissionFrame(true);
        return;
      }

      requestActive.current = false;
      setFailed(true);
    } catch {
      requestActive.current = false;
      setFailed(true);
    }
  };

  const warning = failed
    ? { ...AdBlockerWarning, note: 'ZenX could not enable AdBlocker. Try again.' }
    : AdBlockerWarning;

  return <ModuleWarning warning={warning} onCancel={() => closePermissionFrame()} onConfirm={() => void allow()} />;
}
