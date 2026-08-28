import { useEffect, useMemo, useState } from 'react';
import { createSevenTvUsernameStyle } from '~/common/Seventv';
import { getSevenTvUserCosmetics } from '~/lib/SeventvCosmetics';
import { useChatFeature } from '~/composables/useChatFeature';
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

export function useSevenTvCosmetics(userId: number, enabled = true): SevenTvUserCosmetics | null {
  const [state, setState] = useState<{ userId: number; cosmetics: SevenTvUserCosmetics | null }>(() => ({
    userId,
    cosmetics: enabled ? (cosmeticsCache.get(userId) ?? null) : null,
  }));

  useEffect(() => {
    if (!enabled) return;

    let active = true;
    void loadCosmetics(userId).then((result) => {
      if (active) setState({ userId, cosmetics: result });
    });
    return (): void => {
      active = false;
    };
  }, [enabled, userId]);

  if (!enabled) return null;
  return state.userId === userId ? state.cosmetics : (cosmeticsCache.get(userId) ?? null);
}

export function useSevenTvUsernameStyle(sender: KickChatSender): React.CSSProperties {
  const enabled = useChatFeature('sevenTvUsernamePaints');
  const cosmetics = useSevenTvCosmetics(sender.id, enabled);
  const fallbackColor = sender.identity.color || '#ffffff';
  return useMemo(() => createSevenTvUsernameStyle(fallbackColor, cosmetics), [cosmetics, fallbackColor]);
}
