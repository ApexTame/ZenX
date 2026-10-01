import type { ModuleEnableWarning } from '~/modules/moduleDefinition';
import { AdBlockerOrigins, AdBlockerPermission } from '~/modules/ad-blocker/adBlockerConfig';

export const AdBlockerWarning: ModuleEnableWarning = {
  title: 'Warning',
  description: "Adblocker violates Kick's Terms of Service, whether it comes from ZenX or another Adblocker.",
  note: 'ZenX needs browser permission to block ad requests. Kick tabs refresh once after permission is granted.',
  confirmLabel: 'Continue',
  permissionRequest: 'ad-blocker',
};

export function getAdBlockerPermissionRequest(): chrome.permissions.Permissions {
  const optional = chrome.runtime.getManifest().optional_permissions ?? [];
  return {
    origins: AdBlockerOrigins,
    permissions: optional.includes(AdBlockerPermission) ? [AdBlockerPermission] : [],
  };
}
