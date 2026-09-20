import type { ModuleEnableWarning } from '~/modules/moduleDefinition';

export const AdBlockerWarning: ModuleEnableWarning = {
  title: 'Warning',
  description: "Adblocker violates Kick's Terms of Service, whether it comes from ZenX or another Adblocker.",
  note: 'ZenX needs browser permission to block ad requests. Kick tabs refresh once after permission is granted.',
  confirmLabel: 'Continue',
  permissionRequest: 'ad-blocker',
};
