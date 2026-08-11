import { asRecord } from '~/common/objects';
import { kickApiRequest } from '~/lib/kickApi';
import type { KickChatSender } from '~/types/chat';
import type { UserCardRole, UserCardRoles } from '~/types/userCard';

const roleKeys: UserCardRole[] = ['moderator', 'vip', 'og'];

function matchesUser(value: unknown, sender: KickChatSender): boolean {
  const record = asRecord(value);
  if (!record) return false;
  const id = Number(record.id ?? record.user_id);
  const username = String(record.username ?? record.slug ?? '').toLocaleLowerCase();
  return (
    id === sender.id || username === sender.username.toLocaleLowerCase() || username === sender.slug.toLocaleLowerCase()
  );
}

export function responseHasUserRole(response: unknown, role: UserCardRole, sender: KickChatSender): boolean {
  const root = asRecord(response);
  const payload = root?.data ?? response;
  if (Array.isArray(payload)) return payload.some((candidate) => matchesUser(candidate, sender));
  const data = asRecord(payload);
  if (!data) return false;
  const values = [data[role], data[`${role}s`], data.users, data.items].filter((value) => value !== undefined);
  return values.some((value) =>
    Array.isArray(value) ? value.some((candidate) => matchesUser(candidate, sender)) : matchesUser(value, sender),
  );
}

function getRoleEndpoint(channelSlug: string, role: UserCardRole): string {
  return `https://kick.com/api/internal/v1/channels/${encodeURIComponent(channelSlug)}/community/${role}s`;
}

export async function getUserCardRoles(
  channelSlug: string,
  sender: KickChatSender,
  signal: AbortSignal,
): Promise<UserCardRoles> {
  const roles = await Promise.all(
    roleKeys.map(async (role) => {
      const response = await kickApiRequest(getRoleEndpoint(channelSlug, role), { method: 'GET' }, signal);
      return responseHasUserRole(await response.json(), role, sender);
    }),
  );
  return { moderator: roles[0] ?? false, vip: roles[1] ?? false, og: roles[2] ?? false };
}

export async function setUserCardRole(
  channelSlug: string,
  sender: KickChatSender,
  role: UserCardRole,
  enabled: boolean,
): Promise<void> {
  const endpoint = getRoleEndpoint(channelSlug, role);
  await kickApiRequest(
    enabled ? endpoint : `${endpoint}/${encodeURIComponent(sender.username)}`,
    enabled ? { method: 'POST', body: JSON.stringify({ username: sender.username }) } : { method: 'DELETE' },
  );
}
