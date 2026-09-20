import type { ModulePermissionRequest } from '~/modules/moduleDefinition';

const extensionUrl = chrome.runtime.getURL('/');
const extensionOrigin = new URL(extensionUrl).origin;
const isFirefox = extensionUrl.startsWith('moz-extension://');

let permissionFrame: HTMLIFrameElement | null = null;

function getPermissionCloseReload(value: unknown): boolean | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;

  const message = value as Record<string, unknown>;
  return message.type === 'permission-close' ? message.reloadTabs === true : null;
}

function removePermissionFrame(): void {
  permissionFrame?.remove();
  permissionFrame = null;
}

export function openModulePermission(permission: ModulePermissionRequest): void {
  if (permission !== 'ad-blocker') return;

  if (isFirefox) {
    void chrome.runtime.sendMessage({ type: 'ad-blocker-open-permission' }).catch(() => undefined);
    return;
  }

  if (permissionFrame?.isConnected) return;

  const frame = document.createElement('iframe');
  frame.className = 'zenx-module-permission-frame';
  frame.src = chrome.runtime.getURL('index.html?permission=ad-blocker');
  frame.title = 'ZenX AdBlocker permission';
  frame.addEventListener('load', () => frame.contentWindow?.focus(), { once: true });
  document.documentElement.append(frame);
  permissionFrame = frame;
}

export function handleModulePermissionMessage(event: MessageEvent<unknown>): boolean {
  const reloadTabs = getPermissionCloseReload(event.data);
  if (
    !permissionFrame ||
    event.source !== permissionFrame.contentWindow ||
    event.origin !== extensionOrigin ||
    reloadTabs === null
  ) {
    return false;
  }

  removePermissionFrame();
  if (reloadTabs) {
    void chrome.runtime.sendMessage({ type: 'ad-blocker-reload-tabs' }).catch(() => undefined);
  }
  return true;
}
