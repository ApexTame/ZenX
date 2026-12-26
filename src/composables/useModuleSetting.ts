import { useCallback, useSyncExternalStore } from 'react';
import { loadModuleSettings, readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import type { SettingValue } from '~/common/settings';

export function useModuleSetting(id: string | undefined): SettingValue | undefined {
  const subscribe = useCallback(
    (onChange: () => void): (() => void) => {
      if (!id) return (): void => undefined;
      const unsubscribe = subscribeModuleSetting(id, onChange);
      loadModuleSettings();
      return unsubscribe;
    },
    [id],
  );
  const getSnapshot = useCallback((): SettingValue | undefined => (id ? readModuleSetting(id) : undefined), [id]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useToggleSetting(id: string | undefined, defaultValue = false): boolean {
  const value = useModuleSetting(id);
  return typeof value === 'boolean' ? value : defaultValue;
}

export function useNumberSetting(id: string | undefined, defaultValue: number, min: number, max: number): number {
  const value = useModuleSetting(id);
  if (typeof value !== 'number' || !Number.isFinite(value)) return defaultValue;
  return Math.min(max, Math.max(min, value));
}
