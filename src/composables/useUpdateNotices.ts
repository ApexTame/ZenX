import { useEffect, useSyncExternalStore } from 'react';
import {
  getUpdateNoticeSnapshot,
  loadUpdateNotices,
  markUpdatesSeen,
  subscribeUpdateNotices,
} from '~/store/updateNotices';
import type { UpdateNoticeState } from '~/store/updateNotices';

interface UpdateNotices extends UpdateNoticeState {
  markSeen: (fixes: boolean, moduleIds: string[]) => void;
}

export function useUpdateNotices(): UpdateNotices {
  const snapshot = useSyncExternalStore(subscribeUpdateNotices, getUpdateNoticeSnapshot, getUpdateNoticeSnapshot);

  useEffect(() => {
    // Remounting retries acknowledgments that failed to persist.
    loadUpdateNotices();
  }, []);

  return { ...snapshot, markSeen: markUpdatesSeen };
}
