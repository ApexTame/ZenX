import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { getBadgeLookupKeys } from '~/common/chat/badgePresentation';
import { getUserCardRoles, setUserCardRole } from '~/lib/Kick/getUser';
import type { KickChatSender } from '~/types/chat';
import type { UserCardRole, UserCardRoles } from '~/types/user';

interface RoleState {
  key: string;
  roles: UserCardRoles;
  overrides: Partial<UserCardRoles>;
  busyRole: UserCardRole | null;
  error: string;
}

function getInitialRoles(sender: KickChatSender): UserCardRoles {
  const imageBadges = (sender.identity.badges_v2 ?? []).map((badge) => ({ type: badge.badge_type, text: badge.name }));
  const keys = new Set([...sender.identity.badges, ...imageBadges].flatMap(getBadgeLookupKeys));
  return { moderator: keys.has('moderator'), vip: keys.has('vip'), og: keys.has('og') };
}

export function useUserCardRoles(channelSlug: string, sender: KickChatSender, enabled: boolean) {
  const key = `${channelSlug}:${sender.id}:${sender.username}:${sender.slug}:${enabled}`;
  const [state, setState] = useState<RoleState | null>(null);
  const initial: RoleState = { key, roles: getInitialRoles(sender), overrides: {}, busyRole: null, error: '' };
  const current = state?.key === key ? state : initial;
  const roles = { ...current.roles, ...current.overrides };
  const lifetime = useRef<{ key: string; controller: AbortController; busy: boolean } | null>(null);
  const loadRoles = useEffectEvent((signal: AbortSignal) => getUserCardRoles(channelSlug, sender, signal));
  const receiveRoles = useEffectEvent((nextRoles: UserCardRoles | null, requestedKey: string): void => {
    if (requestedKey !== key) return;
    setState((previous) => ({
      ...(previous?.key === key ? previous : initial),
      ...(nextRoles ? { roles: nextRoles } : { error: 'Could not load channel roles.' }),
    }));
  });

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const session = { key, controller, busy: false };
    lifetime.current = session;
    void loadRoles(controller.signal)
      .then((nextRoles) => {
        if (!controller.signal.aborted) receiveRoles(nextRoles, key);
      })
      .catch(() => {
        if (!controller.signal.aborted) receiveRoles(null, key);
      });
    return (): void => {
      controller.abort();
      if (lifetime.current === session) lifetime.current = null;
    };
  }, [key, enabled]);

  const toggleRole = (role: UserCardRole): void => {
    const session = lifetime.current;
    if (!enabled || !session || session.key !== key || session.controller.signal.aborted || session.busy) return;
    session.busy = true;
    const next = !roles[role];
    setState({ ...current, busyRole: role, error: '' });
    void setUserCardRole(channelSlug, sender, role, next)
      .then(() => {
        if (!session.controller.signal.aborted)
          setState((previous) =>
            previous?.key === key
              ? {
                  ...previous,
                  overrides: { ...previous.overrides, [role]: next },
                }
              : previous,
          );
      })
      .catch(() => {
        if (!session.controller.signal.aborted)
          setState((previous) =>
            previous?.key === key
              ? {
                  ...previous,
                  error: `Could not ${next ? 'add' : 'remove'} the ${role} role.`,
                }
              : previous,
          );
      })
      .finally(() => {
        session.busy = false;
        if (!session.controller.signal.aborted)
          setState((previous) => (previous?.key === key ? { ...previous, busyRole: null } : previous));
      });
  };

  return { roles, busyRole: current.busyRole, error: current.error, toggleRole };
}
