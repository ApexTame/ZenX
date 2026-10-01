import { useEffect, useRef, useState } from 'react';
import { getBadgeLookupKeys } from '~/common/chat/badgePresentation';
import { getUserCardRoles, setUserCardRole } from '~/lib/Kick/getUser';
import type { KickChatSender } from '~/types/chat';
import type { UserCardRole, UserCardRoles } from '~/types/user';

interface UserCardRoleState {
  roles: UserCardRoles;
  busyRole: UserCardRole | null;
  error: string;
  toggleRole: (role: UserCardRole) => void;
}

function getInitialRoles(sender: KickChatSender): UserCardRoles {
  const imageBadges = (sender.identity.badges_v2 ?? []).map((badge) => ({ type: badge.badge_type, text: badge.name }));
  const keys = new Set([...sender.identity.badges, ...imageBadges].flatMap(getBadgeLookupKeys));
  return { moderator: keys.has('moderator'), vip: keys.has('vip'), og: keys.has('og') };
}

export function useUserCardRoles(channelSlug: string, sender: KickChatSender, enabled: boolean): UserCardRoleState {
  const [roles, setRoles] = useState<UserCardRoles>(() => getInitialRoles(sender));
  const [busyRole, setBusyRole] = useState<UserCardRole | null>(null);
  const [error, setError] = useState('');
  const lifetime = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    lifetime.current = controller;
    void getUserCardRoles(channelSlug, sender, controller.signal)
      .then((nextRoles) => {
        if (!controller.signal.aborted) setRoles(nextRoles);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load channel roles.');
      });
    return (): void => controller.abort();
  }, [channelSlug, enabled, sender]);

  const toggleRole = (role: UserCardRole): void => {
    const controller = lifetime.current;
    if (busyRole || !controller || controller.signal.aborted) return;
    const enabledRole = !roles[role];
    setBusyRole(role);
    setError('');
    void setUserCardRole(channelSlug, sender, role, enabledRole)
      .then(() => {
        if (!controller.signal.aborted) setRoles((current) => ({ ...current, [role]: enabledRole }));
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(`Could not ${enabledRole ? 'add' : 'remove'} the ${role} role.`);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusyRole(null);
      });
  };

  return { roles, busyRole, error, toggleRole };
}
