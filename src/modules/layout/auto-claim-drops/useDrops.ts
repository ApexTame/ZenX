import { useSyncExternalStore } from 'react';
import { readDrops, subscribeDrops } from '~/modules/layout/auto-claim-drops/dropStore';

export function useDrops() {
  return useSyncExternalStore(subscribeDrops, readDrops, readDrops);
}
