import { useMemo, useSyncExternalStore } from 'react';
import { useModuleSetting } from '~/composables/useModuleSetting';
import { getTimestampVisibility, normalizeTimestampFormat, subscribeTimestampVisibility } from '~/store/timestamps';
import type { TimestampSettings } from '~/store/timestamps';

export function useTimestampSettings(): TimestampSettings {
  const enabled = useSyncExternalStore(subscribeTimestampVisibility, getTimestampVisibility, getTimestampVisibility);
  const format = normalizeTimestampFormat(useModuleSetting('timestamp-format'));

  return useMemo(() => ({ enabled, format }), [enabled, format]);
}
