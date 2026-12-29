import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { getSenderBadgeKeys } from '~/common/chat/badgePresentation';
import { getUserCardRoles, setUserCardRole } from '~/lib/Kick/getUser';
import type { KickChatSender } from '~/types/chat';
import type { UserCardRole, UserCardRoles } from '~/types/user';

interface RoleState {
  key: { user: string; access: AbortSignal | null };
  roles: UserCardRoles;
  overrides: Partial<UserCardRoles>;
  busyRole: UserCardRole | null;
  error: string;
}

function getInitialRoles(sender: KickChatSender): UserCardRoles {
  const keys = getSenderBadgeKeys(sender);
  return { moderator: keys.has('moderator'), vip: keys.has('vip'), og: keys.has('og') };
}

export function useUserCardRoles(channelSlug: string, sender: KickChatSender, access: AbortSignal | null) {
  const user = `${channelSlug}:${sender.id}:${sender.username}:${sender.slug}`;
  const key = useMemo(() => ({ user, access }), [user, access]);
  const [state, setState] = useState<RoleState | null>(null);
  const initial: RoleState = { key, roles: getInitialRoles(sender), overrides: {}, busyRole: null, error: '' };
  const current = state?.key === key ? state : initial;
  const roles = { ...current.roles, ...current.overrides };
  const lifetime = useRef<{ key: RoleState['key']; signal: AbortSignal; busy: boolean } | null>(null);
  const loadRoles = useEffectEvent((signal: AbortSignal) => getUserCardRoles(channelSlug, sender, signal));
  const receiveRoles = useEffectEvent((nextRoles: UserCardRoles | null, requestedKey: RoleState['key']): void => {
    if (requestedKey !== key) return;
    setState((previous) => ({
      ...(previous?.key === key ? previous : initial),
      ...(nextRoles ? { roles: nextRoles } : { error: 'Could not load channel roles.' }),
    }));
  });

  useEffect(() => {
    if (!key.access || key.access.aborted) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, key.access]);
    const session = { key, signal, busy: false };
    lifetime.current = session;
    loadRoles(signal)
      .then((nextRoles) => {
        if (!signal.aborted) receiveRoles(nextRoles, key);
      })
      .catch(() => {
        if (!signal.aborted) receiveRoles(null, key);
      });
    return (): void => {
      controller.abort();
      if (lifetime.current === session) lifetime.current = null;
    };
  }, [key]);

  const toggleRole = (role: UserCardRole): void => {
    const session = lifetime.current;
    if (!access || !session || session.key !== key || session.signal.aborted || session.busy) return;
    session.busy = true;
    const next = !roles[role];
    setState({ ...current, busyRole: role, error: '' });
    const finish = (success: boolean): void => {
      session.busy = false;
      if (session.signal.aborted) return;
      setState((previous) => {
        if (previous?.key !== key) return previous;
        const changes = success
          ? { overrides: { ...previous.overrides, [role]: next } }
          : { error: `Could not ${next ? 'add' : 'remove'} the ${role} role.` };
        return { ...previous, ...changes, busyRole: null };
      });
    };
    setUserCardRole(channelSlug, sender, role, next, access).then(
      () => finish(true),
      () => finish(false),
    );
  };

  return { roles, busyRole: current.busyRole, error: current.error, toggleRole };
}
