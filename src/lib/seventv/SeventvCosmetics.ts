import { asRecord, readString } from '~/common/objects';
import { fetchJson, withTimeoutSignal } from '~/lib/http';
import { getSevenTvUserConnection, SevenTvGraphQlUrl } from '~/lib/seventv/api';
import type { SevenTvBadge, SevenTvPaint, SevenTvUserCosmetics } from '~/types/seventv';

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

const validPaintFunctions = new Set<SevenTvPaint['function']>(['LINEAR_GRADIENT', 'RADIAL_GRADIENT', 'URL']);

function parsePaint(value: unknown): SevenTvPaint | null {
  const paint = asRecord(value);
  const id = readString(paint, 'id');
  const fn = paint?.function;
  if (!id || typeof fn !== 'string' || !validPaintFunctions.has(fn as SevenTvPaint['function'])) return null;

  const stops = Array.isArray(paint?.stops)
    ? paint.stops.flatMap((entry) => {
        const stop = asRecord(entry);
        return typeof stop?.at === 'number' && typeof stop.color === 'number'
          ? [{ at: stop.at, color: stop.color }]
          : [];
      })
    : [];
  const shadows = Array.isArray(paint?.shadows)
    ? paint.shadows.flatMap((entry) => {
        const shadow = asRecord(entry);
        return typeof shadow?.x_offset === 'number' &&
          typeof shadow.y_offset === 'number' &&
          typeof shadow.radius === 'number' &&
          typeof shadow.color === 'number'
          ? [{ x_offset: shadow.x_offset, y_offset: shadow.y_offset, radius: shadow.radius, color: shadow.color }]
          : [];
      })
    : [];

  return {
    id,
    name: typeof paint?.name === 'string' ? paint.name : '',
    function: fn as SevenTvPaint['function'],
    color: typeof paint?.color === 'number' ? paint.color : null,
    angle: typeof paint?.angle === 'number' ? paint.angle : 0,
    shape: typeof paint?.shape === 'string' ? paint.shape : '',
    image_url: typeof paint?.image_url === 'string' ? paint.image_url : '',
    repeat: paint?.repeat === true,
    stops,
    shadows,
  };
}

function parseBadge(value: unknown): SevenTvBadge | null {
  const badge = asRecord(value);
  const id = readString(badge, 'id');
  if (!id) return null;
  return {
    id,
    name: typeof badge?.name === 'string' ? badge.name : '',
    tooltip: typeof badge?.tooltip === 'string' ? badge.tooltip : '',
  };
}

export async function getSevenTvUserCosmetics(
  kickUserId: number,
  signal?: AbortSignal,
): Promise<SevenTvUserCosmetics | null> {
  const requestSignal = withTimeoutSignal(10_000, signal);
  const connection = await getSevenTvUserConnection(kickUserId, requestSignal, '7TV cosmetics request failed');
  const style = asRecord(asRecord(asRecord(connection)?.user)?.style);
  if (!style) return null;

  const paintId = readString(style, 'paint_id');
  const badgeId = readString(style, 'badge_id');
  const cosmeticIds = [paintId, badgeId].filter((id): id is string => id !== null);
  if (!cosmeticIds.length) return { paint: null, badge: null };

  const result = await fetchJson(SevenTvGraphQlUrl, {
    method: 'POST',
    json: { query: cosmeticsQuery, variables: { list: cosmeticIds } },
    signal: requestSignal,
    errorLabel: '7TV cosmetics request failed',
  });
  const cosmetics = asRecord(asRecord(asRecord(result)?.data)?.cosmetics);
  if (!cosmetics) throw new Error('7TV returned no cosmetics response.');

  const paints = Array.isArray(cosmetics.paints)
    ? cosmetics.paints.map(parsePaint).filter((paint): paint is SevenTvPaint => paint !== null)
    : [];
  const badges = Array.isArray(cosmetics.badges)
    ? cosmetics.badges.map(parseBadge).filter((badge): badge is SevenTvBadge => badge !== null)
    : [];

  return {
    paint: paintId ? (paints.find((paint) => paint.id === paintId) ?? null) : null,
    badge: badgeId ? (badges.find((badge) => badge.id === badgeId) ?? null) : null,
  };
}
