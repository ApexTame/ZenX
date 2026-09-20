type AdBlockerDnrPermission = 'declarativeNetRequest' | 'declarativeNetRequestWithHostAccess';

type ManifestWithOptionalPermissions = chrome.runtime.Manifest & {
  optional_permissions?: string[];
  optional_host_permissions?: string[];
};

function getManifest(): ManifestWithOptionalPermissions {
  return chrome.runtime.getManifest() as ManifestWithOptionalPermissions;
}

function getAdBlockerOrigins(): string[] {
  return getManifest().optional_host_permissions ?? [];
}

function getOptionalDnrPermission(): AdBlockerDnrPermission | null {
  const permissions = getManifest().optional_permissions ?? [];
  if (permissions.includes('declarativeNetRequest')) return 'declarativeNetRequest';
  if (permissions.includes('declarativeNetRequestWithHostAccess')) return 'declarativeNetRequestWithHostAccess';
  return null;
}

function getAdBlockerPermissionRequest(): chrome.permissions.Permissions {
  const origins = getAdBlockerOrigins();
  const permission = getOptionalDnrPermission();
  if (!permission || (permission === 'declarativeNetRequestWithHostAccess' && chrome.declarativeNetRequest)) {
    return { origins };
  }

  return { permissions: [permission], origins };
}

export function hasAdBlockerPermission(): Promise<boolean> {
  return chrome.permissions.contains(getAdBlockerPermissionRequest());
}

export function requestAdBlockerPermission(): Promise<boolean> {
  return chrome.permissions.request(getAdBlockerPermissionRequest());
}

export async function removeAdBlockerPermission(): Promise<boolean> {
  const originsRemoved = await chrome.permissions.remove({ origins: getAdBlockerOrigins() });
  const permission = getOptionalDnrPermission();
  if (!permission) return originsRemoved;

  const permissionRemoved = await chrome.permissions.remove({ permissions: [permission] });
  return originsRemoved || permissionRemoved;
}
