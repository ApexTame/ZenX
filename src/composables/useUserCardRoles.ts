import { useEffect, useState } from 'react';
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

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void getUserCardRoles(channelSlug, sender, controller.signal)
      .then(setRoles)
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load channel roles.');
      });
    return (): void => controller.abort();
  }, [channelSlug, enabled, sender]);

  const toggleRole = (role: UserCardRole): void => {
    if (busyRole) return;
    const enabledRole = !roles[role];
    setBusyRole(role);
    setError('');
    void setUserCardRole(channelSlug, sender, role, enabledRole)
      .then(() => setRoles((current) => ({ ...current, [role]: enabledRole })))
      .catch(() => setError(`Could not ${enabledRole ? 'add' : 'remove'} the ${role} role.`))
      .finally(() => setBusyRole(null));
  };

  return { roles, busyRole, error, toggleRole };
}
