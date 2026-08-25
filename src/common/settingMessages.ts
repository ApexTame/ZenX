export type SettingValue = boolean | number | string;
export type SettingMessageType = 'zenx-setting-update' | 'zenx-setting-sync' | 'settings-update';

export interface SettingMessage {
  type: SettingMessageType;
  id: string;
  value: SettingValue;
}

export const ModuleSettingsStorageKey = 'zenx-module-settings';

export function isSettingValue(value: unknown): value is SettingValue {
  return (
    typeof value === 'boolean' || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
  );
}

export function isSettingMessage(value: unknown, type: SettingMessageType): value is SettingMessage {
  if (!value || typeof value !== 'object') return false;
  return (
    'type' in value &&
    value.type === type &&
    'id' in value &&
    typeof value.id === 'string' &&
    'value' in value &&
    isSettingValue(value.value)
  );
}

export function parseStoredModuleSettings(value: unknown): Record<string, SettingValue> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};

  return Object.fromEntries(Object.entries(value).filter(([id, setting]) => id.length > 0 && isSettingValue(setting)));
}

export function mergeStoredModuleSetting(
  settings: unknown,
  id: string,
  value: SettingValue,
): Record<string, SettingValue> {
  return { ...parseStoredModuleSettings(settings), [id]: value };
}
