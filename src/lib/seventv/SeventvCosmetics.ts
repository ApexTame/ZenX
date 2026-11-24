import type { SevenTvBadge, SevenTvPaint, SevenTvUserCosmetics } from '~/types/seventv';

interface SevenTvUserStyle {
  paint_id?: string | null;
  badge_id?: string | null;
}

interface SevenTvUserResponse {
  user?: {
    style?: SevenTvUserStyle | null;
  } | null;
}

const sevenTvApi = 'https://7tv.io/v3';
const sevenTvGraphQl = 'https://api.7tv.app/v3/gql';
const cosmeticsQuery = `
  query GetCosmetics($list: [ObjectID!]) {
    cosmetics(list: $list) {
      paints {
        id name function color angle shape image_url repeat
        stops { at color }
        shadows { x_offset y_offset radius color }
      }
      badges { id name tooltip }
    }
  }
`;

interface CosmeticsResponse {
  data?: {
    cosmetics?: {
      paints?: SevenTvPaint[];
      badges?: SevenTvBadge[];
    };
  };
}

async function fetchJson<Response>(url: string, init: RequestInit, allowMissing = false): Promise<Response | null> {
  const response = await fetch(url, init);
  if (allowMissing && response.status === 404) return null;
  if (!response.ok) throw new Error(`7TV cosmetics request failed (${response.status}).`);
  return response.json() as Promise<Response>;
}

function emptyCosmetics(): SevenTvUserCosmetics {
  return { paint: null, badge: null };
}

export async function getSevenTvUserCosmetics(
  kickUserId: number,
  signal?: AbortSignal,
): Promise<SevenTvUserCosmetics | null> {
  const timeout = AbortSignal.timeout(10_000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const connection = await fetchJson<SevenTvUserResponse>(
    `${sevenTvApi}/users/KICK/${kickUserId}`,
    { headers: { Accept: 'application/json' }, signal: requestSignal },
    true,
  );
  const style = connection?.user?.style;
  if (!style) return null;

  const cosmeticIds = [style.paint_id, style.badge_id].filter((id): id is string => Boolean(id));
  if (!cosmeticIds.length) return emptyCosmetics();

  const result = await fetchJson<CosmeticsResponse>(sevenTvGraphQl, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: cosmeticsQuery, variables: { list: cosmeticIds } }),
    signal: requestSignal,
  });
  const cosmetics = result?.data?.cosmetics;
  if (!cosmetics) throw new Error('7TV returned no cosmetics response.');

  return {
    paint: cosmetics.paints?.find((paint) => paint.id === style.paint_id) ?? null,
    badge: cosmetics.badges?.find((badge) => badge.id === style.badge_id) ?? null,
  };
}
