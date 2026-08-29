import { asRecord } from '~/common/objects';
import { kickApiRequest } from '~/lib/kickApi';
import type { FollowedChannel } from '~/types/channel';

interface FollowedChannelsPage {
  channels: FollowedChannel[];
  nextCursor: number | string | null;
}

export type FollowedChannelsRequest = (url: string, init: RequestInit) => Promise<Response>;

function readText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readCursor(value: unknown): number | string | null {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value;
  if (typeof value === 'string' && value.trim()) return value.trim();
  return null;
}

export function readFollowedChannel(value: unknown): FollowedChannel | null {
  const channel = asRecord(value);
  if (!channel) return null;

  const channelSlug = readText(channel.channel_slug);
  const username = readText(channel.user_username);
  if (!channelSlug || !username) return null;

  const viewerCount = channel.viewer_count;
  return {
    categoryName: readText(channel.category_name),
    channelSlug,
    isLive: channel.is_live === true,
    profilePicture: readText(channel.profile_picture),
    sessionTitle: readText(channel.session_title),
    showViewerCount: channel.show_view_count !== false,
    username,
    viewerCount: typeof viewerCount === 'number' && Number.isFinite(viewerCount) && viewerCount >= 0 ? viewerCount : 0,
  };
}

export function readFollowedChannelsPage(value: unknown): FollowedChannelsPage | null {
  const page = asRecord(value);
  if (!page || !Array.isArray(page.channels)) return null;

  return {
    channels: page.channels.flatMap((channel) => {
      const followedChannel = readFollowedChannel(channel);
      return followedChannel ? [followedChannel] : [];
    }),
    nextCursor: readCursor(page.nextCursor ?? page.next_cursor),
  };
}

export async function getFollowedChannels(
  signal: AbortSignal,
  request?: FollowedChannelsRequest,
): Promise<FollowedChannel[]> {
  const channels = new Map<string, FollowedChannel>();
  const visitedCursors = new Set<string>();
  let cursor: number | string | null = null;

  try {
    while (true) {
      const url = new URL('https://kick.com/api/v2/channels/followed');
      if (cursor !== null) url.searchParams.set('cursor', String(cursor));

      const response = request
        ? await request(url.toString(), {
            credentials: 'include',
            headers: { Accept: 'application/json' },
            signal,
          })
        : await kickApiRequest(url.toString(), { method: 'GET' }, signal);
      if (!response.ok) throw new Error(`Followed channels request failed (${response.status}).`);

      const page = readFollowedChannelsPage(await response.json());
      if (!page) throw new Error('Followed channels response was invalid.');

      page.channels.forEach((channel) => channels.set(channel.channelSlug, channel));
      if (page.nextCursor === null) break;

      const cursorKey = String(page.nextCursor);
      if (visitedCursors.has(cursorKey)) break;
      visitedCursors.add(cursorKey);
      cursor = page.nextCursor;
    }
  } catch (error) {
    if (!signal.aborted) throw error;
  }

  return [...channels.values()];
}
