import { useCallback, useSyncExternalStore } from 'react';
import { loadModuleSettings, readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import type { StoredSettingValue } from '~/db/moduleSettings';

export function useModuleSetting(id: string | undefined): StoredSettingValue | undefined {
  const subscribe = useCallback(
    (onChange: () => void): (() => void) => {
      if (!id) return (): void => undefined;
      const unsubscribe = subscribeModuleSetting(id, onChange);
      void loadModuleSettings();
      return unsubscribe;
    },
    [id],
  );
  const getSnapshot = useCallback((): StoredSettingValue | undefined => (id ? readModuleSetting(id) : undefined), [id]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useToggleSetting(id: string | undefined, defaultValue = false): boolean {
  const value = useModuleSetting(id);
  return typeof value === 'boolean' ? value : defaultValue;
}
