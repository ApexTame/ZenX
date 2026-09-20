import { useEffect, useState } from 'react';
import { getCurrentUser } from '~/lib/Kick/getUser';
import { subscribeKickAuthorization } from '~/lib/Kick/request';
import type { CurrentUser } from '~/types/user';

export function useCurrentUser(): CurrentUser | null {
  const [user, setUser] = useState<CurrentUser | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let requestId = 0;

    const load = (): void => {
      const currentRequestId = ++requestId;
      void getCurrentUser(controller.signal)
        .then((currentUser) => {
          if (controller.signal.aborted || currentRequestId !== requestId) return;
          setUser(currentUser);
        })
        .catch(() => undefined);
    };

    const unsubscribe = subscribeKickAuthorization(load);
    load();

    return (): void => {
      controller.abort();
      unsubscribe();
    };
  }, []);

  return user;
}
