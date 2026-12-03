import { asRecord, readString } from '~/common/objects';
import { fetchJson } from '~/lib/http';
import type { ChatEmote, EmoteScope } from '~/types/emotes';

export const SevenTvApiBase = 'https://7tv.io/v3';
export const SevenTvGraphQlUrl = 'https://api.7tv.app/v3/gql';

export interface SevenTvEmoteParseContext {
  scope: EmoteScope;
  setName: string;
  avatarUrl?: string;
}

export function getSevenTvUserConnection(
  kickUserId: number,
  signal: AbortSignal,
  errorLabel: string,
): Promise<unknown> {
  return fetchJson(`${SevenTvApiBase}/users/KICK/${kickUserId}`, {
    allowStatuses: [404],
    signal,
    errorLabel,
  });
}

export function parseSevenTvActiveEmote(value: unknown, context: SevenTvEmoteParseContext): ChatEmote | null {
  const activeEmote = asRecord(value);
  const data = asRecord(activeEmote?.data);
  const id = readString(data, 'id') ?? readString(activeEmote, 'id');
  const name = readString(activeEmote, 'name');
  if (!id || !name) return null;

  const flags = activeEmote?.flags;
  return {
    id,
    name,
    imageUrl: `https://cdn.7tv.app/emote/${id}/2x.webp`,
    provider: 'seventv',
    scope: context.scope,
    setName: context.setName,
    zeroWidth: typeof flags === 'number' && (flags & 1) === 1,
    ...(context.avatarUrl ? { avatarUrl: context.avatarUrl } : {}),
  };
}
