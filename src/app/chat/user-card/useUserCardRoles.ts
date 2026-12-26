import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { getSenderBadgeKeys } from '~/common/chat/badgePresentation';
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
  const keys = getSenderBadgeKeys(sender);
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
    loadRoles(controller.signal)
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
    const finish = (success: boolean): void => {
      session.busy = false;
      if (session.controller.signal.aborted) return;
      setState((previous) => {
        if (previous?.key !== key) return previous;
        const changes = success
          ? { overrides: { ...previous.overrides, [role]: next } }
          : { error: `Could not ${next ? 'add' : 'remove'} the ${role} role.` };
        return { ...previous, ...changes, busyRole: null };
      });
    };
    setUserCardRole(channelSlug, sender, role, next).then(
      () => finish(true),
      () => finish(false),
    );
  };

  return { roles, busyRole: current.busyRole, error: current.error, toggleRole };
}
