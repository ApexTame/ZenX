import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { getUpdateNoticeState } from '~/common/updateNotices';
import {
  getUpdateNoticeSnapshot,
  loadUpdateNotices,
  markUpdatesSeen,
  subscribeUpdateNotices,
} from '~/store/updateNotices';

interface UpdateNotices {
  fixes: boolean;
  moduleIds: Set<string>;
  hasUnread: boolean;
  markSeen: (fixes: boolean, moduleIds: string[]) => void;
}

export function useUpdateNotices(): UpdateNotices {
  const snapshot = useSyncExternalStore(subscribeUpdateNotices, getUpdateNoticeSnapshot, getUpdateNoticeSnapshot);

  useEffect(() => {
    void loadUpdateNotices();
  }, []);

  const state = useMemo(
    () =>
      snapshot.loaded
        ? getUpdateNoticeState(snapshot.currentVersion, snapshot.currentModuleIds, snapshot.seenUpdates)
        : { fixes: false, moduleIds: new Set<string>() },
    [snapshot],
  );
  const markSeen = useCallback((fixes: boolean, moduleIds: string[]): void => {
    void markUpdatesSeen(fixes, moduleIds);
  }, []);

  return {
    ...state,
    hasUnread: state.fixes || state.moduleIds.size > 0,
    markSeen,
  };
}
