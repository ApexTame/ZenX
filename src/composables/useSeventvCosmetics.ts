import { useEffect, useMemo, useState } from 'react';
import { createSevenTvUsernameStyle } from '~/common/Seventv';
import { getSevenTvUserCosmetics } from '~/lib/SeventvCosmetics';
import type { KickChatSender } from '~/types/chat';
import type { SevenTvUserCosmetics } from '~/types/Seventv';

const cosmeticsCache = new Map<number, SevenTvUserCosmetics | null>();
const pendingCosmetics = new Map<number, Promise<SevenTvUserCosmetics | null>>();

function loadCosmetics(userId: number): Promise<SevenTvUserCosmetics | null> {
  if (cosmeticsCache.has(userId)) return Promise.resolve(cosmeticsCache.get(userId) ?? null);

  const pending = pendingCosmetics.get(userId);
  if (pending) return pending;

  const request = getSevenTvUserCosmetics(userId).then((cosmetics) => {
    cosmeticsCache.set(userId, cosmetics);
    pendingCosmetics.delete(userId);
    return cosmetics;
  });
  pendingCosmetics.set(userId, request);
  return request;
}

export function useSevenTvCosmetics(userId: number): SevenTvUserCosmetics | null {
  const [state, setState] = useState<{ userId: number; cosmetics: SevenTvUserCosmetics | null }>(() => ({
    userId,
    cosmetics: cosmeticsCache.get(userId) ?? null,
  }));

  useEffect(() => {
    let active = true;
    void loadCosmetics(userId).then((result) => {
      if (active) setState({ userId, cosmetics: result });
    });
    return (): void => {
      active = false;
    };
  }, [userId]);

  return state.userId === userId ? state.cosmetics : (cosmeticsCache.get(userId) ?? null);
}

export function useSevenTvUsernameStyle(sender: KickChatSender): React.CSSProperties {
  const cosmetics = useSevenTvCosmetics(sender.id);
  const fallbackColor = sender.identity.color || '#ffffff';
  return useMemo(() => createSevenTvUsernameStyle(fallbackColor, cosmetics), [cosmetics, fallbackColor]);
}
