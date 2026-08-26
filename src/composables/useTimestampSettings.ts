import { useCallback, useSyncExternalStore } from 'react';
import { readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { getTimestampVisibility, normalizeTimestampFormat, subscribeTimestampVisibility } from '~/store/timestamps';
import type { TimestampSettings } from '~/store/timestamps';

export function useTimestampSettings(): TimestampSettings {
  const enabled = useSyncExternalStore(subscribeTimestampVisibility, getTimestampVisibility, getTimestampVisibility);
  const subscribeFormat = useCallback(
    (listener: () => void): (() => void) => subscribeModuleSetting('timestamp-format', listener),
    [],
  );
  const getFormat = useCallback(
    (): TimestampSettings['format'] => normalizeTimestampFormat(readModuleSetting('timestamp-format')),
    [],
  );
  const format = useSyncExternalStore(subscribeFormat, getFormat, getFormat);

  return { enabled, format };
}
