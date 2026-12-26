import { asRecord, readString } from '~/common/objects';
import { KickApi, kickJson, kickOptionalJson } from '~/lib/Kick/request';
import type { FollowedChannel, SubscriberBadge } from '~/types/channel';

interface KickChatroom {
  id: number;
  channel_id: number;
  chat_mode: string;
  slow_mode: boolean;
  followers_mode: boolean;
  subscribers_mode: boolean;
  emotes_mode: boolean;
  message_interval?: number | null;
}

export interface KickChannel {
  id: number;
  user_id: number;
  slug: string;
  playback_url?: string | null;
  subscription_enabled?: boolean;
  chatroom: KickChatroom;
  user?: {
    profile_pic?: string | null;
  } | null;
  livestream?: {
    session_title?: string;
  } | null;
}

export interface FollowedChannelsPage {
  channels: FollowedChannel[];
  nextCursor: number | string | null;
}

export type FollowedChannelsRequest = (url: string, init: RequestInit) => Promise<Response>;

export function normalizeChannelSlug(value: string): string {
  const normalized = value.trim().toLowerCase();
  const link = /^(?:https?:\/\/)?(?:www\.)?kick\.com\/([^/?#]*)/u.exec(normalized);
  const slug = (link?.[1] ?? normalized).replace(/^@/u, '');
  return /^[a-z0-9_-]{1,100}$/u.test(slug) ? slug : '';
}

// Also passed into IVS workers; keep runtime dependencies inside this function.
export async function getChannel(
  slug: string,
  signal?: AbortSignal,
  cache?: RequestCache,
  request: typeof fetch = fetch,
): Promise<KickChannel> {
  const response = await request(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`, {
    credentials: 'include',
    signal,
    cache,
  });

  if (!response.ok) {
    throw new Error(`Could not load the Kick channel (${response.status}).`);
  }

  const channel = (await response.json()) as Partial<KickChannel> | null;
  if (
    !channel ||
    typeof channel !== 'object' ||
    typeof channel.id !== 'number' ||
    typeof channel.user_id !== 'number' ||
    typeof channel.slug !== 'string' ||
    !channel.chatroom ||
    typeof channel.chatroom.id !== 'number' ||
    typeof channel.chatroom.channel_id !== 'number'
  ) {
    throw new Error('Kick returned an invalid channel response.');
  }

  return channel as KickChannel;
}

async function getChannelV1(slug: string, signal: AbortSignal): Promise<Record<string, unknown> | null> {
  return asRecord(
    await kickOptionalJson(`${KickApi.origin}/api/v1/channels/${encodeURIComponent(slug)}`, {
      signal,
      webPlatform: false,
    }),
  );
}

export async function getChannelViewerCount(slug: string, signal: AbortSignal): Promise<number | null> {
  const channel = await getChannelV1(slug, signal);
  const count = asRecord(channel?.livestream)?.viewer_count;
  return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : null;
}

export async function getSubscriberBadges(slug: string, signal: AbortSignal): Promise<SubscriberBadge[]> {
  const channel = await getChannelV1(slug, signal);
  const badges = channel?.subscriber_badges;
  if (!Array.isArray(badges)) return [];

  return badges
    .flatMap((value) => {
      const badge = asRecord(value);
      const id = Number(badge?.id);
      const months = Number(badge?.months);
      return Number.isSafeInteger(id) && id > 0 && Number.isFinite(months)
        ? [
            {
              id,
              months: Math.max(0, Math.trunc(months)),
              imageUrl: `https://files.kick.com/channel_subscriber_badges/${id}/original`,
            },
          ]
        : [];
    })
    .sort((first, second) => first.months - second.months);
}

function readCursor(value: unknown): number | string | null {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value;
  if (typeof value === 'string' && value.trim()) return value.trim();
  return null;
}

function readPositiveInteger(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

export function readFollowedChannel(value: unknown): FollowedChannel | null {
  const channel = asRecord(value);
  if (!channel) return null;

  const channelSlug = readString(channel, 'channel_slug');
  const username = readString(channel, 'user_username');
  if (!channelSlug || !username) return null;

  const viewerCount = channel.viewer_count;
  return {
    channelId: readPositiveInteger(channel.channel_id),
    categoryName: readString(channel, 'category_name') ?? '',
    channelSlug,
    isLive: channel.is_live === true,
    isReserved: channel.is_reserved === true,
    profilePicture: readString(channel, 'profile_picture') ?? '',
    sessionTitle: readString(channel, 'session_title') ?? '',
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
  { request, overview = false }: { request?: FollowedChannelsRequest; overview?: boolean } = {},
): Promise<FollowedChannel[]> {
  const channels = new Map<string, FollowedChannel>();
  const visitedCursors = new Set<string>();
  let cursor: number | string | null = null;

  try {
    while (true) {
      const url = new URL(`${KickApi.origin}/api/v2/channels/${overview ? 'followed-page' : 'followed'}`);
      if (cursor !== null) url.searchParams.set('cursor', String(cursor));

      const rawPage = request
        ? await (async (): Promise<unknown> => {
            const response = await request(url.toString(), {
              credentials: 'include',
              headers: { Accept: 'application/json' },
              signal,
            });
            if (!response.ok) throw new Error(`Followed channels request failed (${response.status}).`);
            return response.json();
          })()
        : await kickJson(url, {
            method: 'GET',
            auth: true,
            xsrf: true,
            signal,
            errorLabel: 'Followed channels request failed',
          });

      const page = readFollowedChannelsPage(rawPage);
      if (!page) throw new Error('Followed channels response was invalid.');

      page.channels.forEach((channel) => channels.set(channel.channelSlug, channel));
      if (page.nextCursor === null) break;

      const cursorKey = String(page.nextCursor);
      if (visitedCursors.has(cursorKey)) throw new Error('Followed channels pagination did not advance.');
      visitedCursors.add(cursorKey);
      cursor = page.nextCursor;
    }
  } catch (error) {
    if (!signal.aborted) throw error;
  }

  return [...channels.values()];
}
