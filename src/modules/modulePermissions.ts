import type { ModulePermissionRequest } from '~/modules/moduleDefinition';

export function requestModulePermission(permission: ModulePermissionRequest): void {
  window.postMessage({ type: 'permission-request', permission }, window.location.origin);
}
