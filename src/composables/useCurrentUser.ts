import { useEffect, useState } from 'react';
import { getCurrentUser } from '~/lib/Kick/getUser';
import type { CurrentUser } from '~/types/user';

export function useCurrentUser(): CurrentUser | null {
  const [user, setUser] = useState<CurrentUser | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    void getCurrentUser(controller.signal)
      .then((currentUser) => {
        if (!controller.signal.aborted) setUser(currentUser);
      })
      .catch(() => undefined);

    return (): void => controller.abort();
  }, []);

  return user;
}
