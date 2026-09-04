import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Subscription } from '~/app/chat/events/Subscription';
import { createChatSurfaceElement, isKickMessageListProps, replaceKickMessageList } from '~/app/chat/kickChatTree';
import { UserCardActions } from '~/app/chat/user-card/UserCardActions';
import { createChatterMap, getChannelSlug, tokenizeChatMessage } from '~/common/chat';
import { getChatStatus } from '~/common/chatStatus';
import { createSevenTvUsernameStyle, sevenTvColorToRgba } from '~/common/Seventv';
import { getAvatarKey, getDefaultAvatarIndex } from '~/common/avatars';
import {
  formatVodLocalTime,
  getKickRoute,
  parseKickTimestamp,
  parsePlaybackTime,
  selectReplayMessages,
} from '~/common/playback';
import {
  getBadgeImageUrl,
  getBadgeKeyFromPath,
  getBadgeLookupKeys,
  getDisplayedImageBadges,
  getImageBadgeTooltip,
  getImageBadgeKeys,
  getLevelBadgeCount,
  getSubscriberBadgeImage,
  getSubscriberMonths,
  getTextBadgeTooltip,
  isSubscriberLevelBadge,
} from '~/common/badges';
import {
  appendChatMessage,
  applyModerationEvent,
  createChatFeed,
  filterModeratedMessages,
  getFirstLiveMessageId,
  getVisibleChatFeed,
  mergeChatHistory,
  setMessageModeration,
  setMessageDeletion,
  setUserModeration,
} from '~/common/chatFeed';
import { getDeletedMessageUpdate, getVisibleModerationState } from '~/common/autoModeration';
import {
  createEmoteMap,
  createEmoteSets,
  formatKickSetName,
  formatSevenTvSetName,
  getMatchingEmotes,
  getQuickEmoteQuery,
  getSuggestionIndex,
  getSevenTvSrcSet,
  mergeEmotes,
} from '~/common/emotes';
import { applySeventvEmoteUpdate, parseSeventvEmoteUpdates } from '~/common/SeventvEmoteUpdates';
import {
  formatChatTimestamp,
  formatModerationEvent,
  getCatchUpScrollTop,
  getPendingChatCount,
  getVisibleChatItems,
  preservePausedChatItems,
  retainChatItems,
} from '~/common/messages';
import { addReplyMetadata } from '~/common/replies';
import { getScrollbarThumb } from '~/common/customScrollbar';
import {
  getAnchoredScrollTop,
  getSubscriptionText,
  getUserCardDateKey,
  hasActiveUserModeration,
  mergeUserCardMessages,
  shouldPrefetchOlderMessages,
} from '~/common/userCard';
import { getChatHistory, getReplayChatHistory, normalizeChatHistory, parseLiveChatMessage } from '~/lib/chat';
import { getEmotesWithContext } from '~/lib/emotes';
import { parseChatEvent } from '~/lib/events';
import {
  banUserAcrossChannels,
  banUserInAllModeratedChannels,
  deleteMessage,
  getModerationAccess,
  pinMessage,
  timeoutUserAcrossChannels,
  unbanUser,
} from '~/lib/moderation';
import { captureKickAuthorization, readRequestAuthorization, waitForKickAuthorization } from '~/lib/kickAuth';
import { parseRealtimeEvents } from '~/lib/realtime';
import { getClipReplaySource, getVodReplaySource } from '~/lib/playback';
import { getKickClipId, normalizeKickClipPreview } from '~/lib/clips';
import { ReplayChat } from '~/lib/replayChat';
import {
  getGiftSubscriptionDialog,
  getUserCardProfile,
  getUserMessageHistory,
  openGiftSubscriptionDialog,
  readUserModerationActive,
} from '~/lib/userCard';
import { responseHasUserRole } from '~/lib/userCardRoles';
import { getCurrentUser } from '~/lib/user';
import {
  getActionMessages,
  parseActionArguments,
  parseActionTimeout,
} from '~/modules/custom-commands/commands/action/actionCommand';
import { parseNativeUserCommand } from '~/composables/chat/useNativeUserCommand';
import { getTypedEmote } from '~/modules/emote-button/typedEmotes';
import { replaceEditorText } from '~/common/editor';
import {
  filterCustomCommands,
  findCustomCommand,
  getCustomCommandCompletion,
  getCustomCommandUsageParts,
  getQuickCommandQuery,
} from '~/modules/custom-commands/commandRegistry';
import type { KickChatMessageResponse } from '~/types/chat';
import type { ChatEmote } from '~/types/emotes';
import type { EditorElementNode, EditorSelection, KickEditor } from '~/types/editor';
import type { UserCardMessage, UserCardProfile } from '~/types/userCard';

test('replaces the native Kick message list through its React renderer', (): void => {
  const symbol = Symbol.for('react.transitional.element');
  const ref = (): void => {};
  const surface = createChatSurfaceElement(symbol, ref);
  const nativeList = {
    $$typeof: symbol,
    type: 'div',
    props: { className: 'no-scrollbar relative', children: [] },
  };
  const chatroom = {
    $$typeof: symbol,
    type: 'div',
    props: { id: 'chatroom-messages', children: nativeList },
  };

  const result = replaceKickMessageList(chatroom, surface);
  assert.equal(result.replaced, true);
  assert.equal((result.node as typeof chatroom).props.children, surface);
  assert.equal(surface.type, 'zenx-container');
  assert.equal(surface.ref, ref);
  assert.equal(isKickMessageListProps({ dynamicWidth: true, messages: [] }), true);
});

test('recognizes Kick clip links and normalizes their preview details', (): void => {
  const clipId = 'clip_01M0MTSYBR8SD8STFDD7PMEET5';
  assert.equal(getKickClipId(`https://kick.com/capped/clips/${clipId}`), clipId);
  assert.equal(getKickClipId(`https://kick.com/clip/${clipId}`), clipId);
  assert.equal(getKickClipId(`https://example.com/capped/clips/${clipId}`), null);
  assert.deepEqual(
    normalizeKickClipPreview({
      clip: {
        id: clipId,
        title: "Ventura's engines are coming soon",
        thumbnail_url: `https://clips.kick.com/clips/a3/${clipId}/thumbnail.webp`,
        creator: { username: 'rache_stephe' },
      },
    }),
    {
      id: clipId,
      title: "Ventura's engines are coming soon",
      creator: 'rache_stephe',
      thumbnailUrl: `https://clips.kick.com/clips/a3/${clipId}/thumbnail.webp`,
    },
  );
});

function createMessage(id: string, content: string): KickChatMessageResponse {
  return {
    id,
    chat_id: 10,
    user_id: 20,
    content,
    type: 'message',
    metadata: null,
    created_at: '2026-08-08T18:00:00Z',
    thread_parent_id: null,
    sender: {
      id: 20,
      username: 'Apex',
      slug: 'apex',
      identity: { color: '#53fc18', badges: [] },
    },
  };
}

test('shows chat status only while the connection needs attention', (): void => {
  assert.equal(getChatStatus({ loading: false, error: null, online: true, connection: 'connected' }), null);
  assert.deepEqual(getChatStatus({ loading: true, error: null, online: true, connection: 'idle' }), {
    kind: 'loading',
    label: 'Loading chat',
  });
  assert.deepEqual(getChatStatus({ loading: false, error: null, online: false, connection: 'reconnecting' }), {
    kind: 'offline',
    label: 'No internet connection',
  });
  assert.deepEqual(getChatStatus({ loading: false, error: 'History unavailable', online: true, connection: 'idle' }), {
    kind: 'error',
    label: 'Chat failed: History unavailable',
  });
});

test('resolves bundled and deterministic default avatars', (): void => {
  assert.equal(getAvatarKey('https://files.kick.com/images/default-avatar-2.png?width=64'), 'default-avatar-2');
  assert.equal(getDefaultAvatarIndex(7, 4), 3);
  assert.equal(getDefaultAvatarIndex(7, 0), -1);
});

test('normalizes chat history and links reply parents', () => {
  const parent = createMessage('parent', 'First message');
  const reply = { ...createMessage('reply', 'Second message'), thread_parent_id: parent.id };

  const messages = normalizeChatHistory([parent, reply]);

  assert.equal(messages.length, 2);
  assert.deepEqual(messages[1]?.reply, { username: 'Apex', content: 'First message' });
});

test('keeps the first live message as the session boundary', () => {
  const first = getFirstLiveMessageId(null, 'message-one');
  assert.equal(first, 'message-one');
  assert.equal(getFirstLiveMessageId(first, 'message-two'), 'message-one');
});

test('sizes and positions the custom chat scrollbar thumb', (): void => {
  assert.deepEqual(getScrollbarThumb(1_000, 200, 400), { height: 40, top: 80 });
  assert.deepEqual(getScrollbarThumb(200, 200, 0), { height: 0, top: 0 });
});

test('uses playback time for VOD chat timestamps', (): void => {
  const startedAt = Date.parse('2026-08-08T17:00:00Z');

  assert.equal(formatChatTimestamp('2026-08-08T17:04:05Z', 'system', startedAt), '04:05');
  assert.equal(formatChatTimestamp('2026-08-08T18:04:05Z', '24-hour', startedAt), '1:04:05');
});

test('forces the selected live timestamp clock format', (): void => {
  const timestamp = '2026-08-08T17:04:05Z';
  assert.match(formatChatTimestamp(timestamp, '12-hour'), /AM|PM/i);
  assert.doesNotMatch(formatChatTimestamp(timestamp, '24-hour'), /AM|PM/i);
  assert.match(formatChatTimestamp(timestamp, '24-hour'), /^\d{2}:\d{2}$/u);
});

test('parses VOD seek labels for local-time previews', (): void => {
  assert.equal(parsePlaybackTime('04:05'), 245);
  assert.equal(parsePlaybackTime('1:04:05'), 3_845);
  assert.equal(parsePlaybackTime('04:75'), null);
  assert.equal(parsePlaybackTime('Live'), null);
});

test('adds the local weekday and date to VOD clock labels', (): void => {
  const startedAt = Date.parse('2026-08-10T17:00:00Z');
  assert.equal(formatVodLocalTime(startedAt, 120, 'en-US', 'UTC'), '5:02 PM Monday, August 10, 2026');
});

test('ignores messages without usable senders or content', () => {
  const empty = createMessage('empty', '   ');
  const missingSender = { ...createMessage('sender', 'Hello'), sender: null };

  assert.deepEqual(normalizeChatHistory([empty, missingSender]), []);
});

test('loads initial history with the Kick chat channel id', async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = '';
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    requestedUrl = String(input);
    return new Response(JSON.stringify({ data: { messages: [] } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    assert.deepEqual(await getChatHistory(987), []);
    assert.equal(requestedUrl, 'https://web.kick.com/api/v1/chat/987/history');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('resolves Kick VOD routes without treating site pages as channels', () => {
  assert.deepEqual(getKickRoute('/apex/videos/video-one'), {
    kind: 'vod',
    channelSlug: 'apex',
    videoId: 'video-one',
  });
  assert.deepEqual(getKickRoute('/clip/clip-one'), {
    kind: 'clip',
    channelSlug: '',
    clipId: 'clip-one',
  });
  assert.deepEqual(getKickRoute('/browse'), { kind: 'unknown', channelSlug: '' });
  assert.deepEqual(getKickRoute('/channel/stream', '', 'dashboard.kick.com'), {
    kind: 'dashboard',
    channelSlug: '',
  });
});

test('loads typed VOD timing and timestamped replay history', async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    requestedUrls.push(url);
    const body = url.includes('/channels/321/videos')
      ? { data: [{ id: 'video-one', start_time: '2026-08-08 17:00:00' }] }
      : { data: { messages: [], cursor: 'older-page' } };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const source = await getVodReplaySource('video-one', 321, 'apex');
    const page = await getReplayChatHistory(987, new Date(source.startedAt).toISOString(), null);

    assert.deepEqual(source, {
      channelSlug: 'apex',
      startedAt: parseKickTimestamp('2026-08-08 17:00:00'),
      offsetSeconds: 0,
    });
    assert.equal(page.cursor, 'older-page');
    assert.deepEqual(requestedUrls, [
      'https://web.kick.com/api/v1/channels/321/videos',
      'https://web.kick.com/api/v1/chat/987/history?start_time=2026-08-08T17%3A00%3A00.000Z',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('resolves clip replay timing through its attached channel VOD', async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    requestedUrls.push(url);
    const body = url.includes('/api/v2/clips/')
      ? {
          clip: {
            id: 'clip-one',
            created_at: '2026-08-08T17:03:00Z',
            started_at: '2026-08-08T17:00:00Z',
            channel_id: 321,
            vod_starts_at: 180,
            channel: { slug: 'apex' },
            vod: { id: 'vod-one' },
          },
        }
      : { data: [{ id: 'vod-one', start_time: '2026-08-08T17:00:00Z' }] };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    assert.deepEqual(await getClipReplaySource('clip-one', ''), {
      channelSlug: 'apex',
      startedAt: Date.parse('2026-08-08T17:00:00Z'),
      offsetSeconds: 180,
    });
    assert.deepEqual(requestedUrls, [
      'https://kick.com/api/v2/clips/clip-one',
      'https://web.kick.com/api/v1/channels/321/videos',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('does not apply a VOD offset twice when a clip has no attached VOD', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (): Promise<Response> =>
    new Response(
      JSON.stringify({
        clip: {
          id: 'standalone-clip',
          created_at: '2026-08-08T17:03:00Z',
          started_at: '2026-08-08T17:00:00Z',
          vod_starts_at: 180,
          channel: { slug: 'apex' },
          vod: null,
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );

  try {
    assert.deepEqual(await getClipReplaySource('standalone-clip', ''), {
      channelSlug: 'apex',
      startedAt: Date.parse('2026-08-08T17:00:00Z'),
      offsetSeconds: 0,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('selects only replay messages at or before the video playhead', () => {
  const first = normalizeChatHistory([
    { ...createMessage('first-replay', 'First'), created_at: '2026-08-08T17:00:01Z' },
  ]);
  const future = normalizeChatHistory([
    { ...createMessage('future-replay', 'Future'), created_at: '2026-08-08T17:00:10Z' },
  ]);

  assert.deepEqual(
    selectReplayMessages([...future, ...first], Date.parse('2026-08-08T17:00:05Z'), 200).map((message) => message.id),
    ['first-replay'],
  );
});

test('follows replay cursors until the continuous backlog window is loaded', async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    requestedUrls.push(url);
    const firstPage = !url.includes('cursor=');
    const message = firstPage
      ? { ...createMessage('replay-current', 'Current'), created_at: '2026-08-08T17:04:59Z' }
      : { ...createMessage('replay-oldest', 'Oldest'), created_at: '2026-08-08T17:00:00Z' };
    return new Response(
      JSON.stringify({ data: { messages: [message], cursor: firstPage ? 'older-page' : 'even-older-page' } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const abortController = new AbortController();
    const replay = new ReplayChat(
      { channelSlug: 'apex', startedAt: Date.parse('2026-08-08T17:00:00Z'), offsetSeconds: 0 },
      987,
      abortController.signal,
    );
    const messages = await replay.getMessages(300, true);

    assert.deepEqual(
      messages.map((message) => message.id),
      ['replay-oldest', 'replay-current'],
    );
    assert.deepEqual(requestedUrls, [
      'https://web.kick.com/api/v1/chat/987/history?start_time=2026-08-08T17%3A05%3A00.000Z',
      'https://web.kick.com/api/v1/chat/987/history?cursor=older-page',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('cancels stale VOD replay requests when the playhead moves again', async () => {
  const originalFetch = globalThis.fetch;
  let abortCount = 0;
  globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const signal = init?.signal;
    return await new Promise<Response>((_resolve, reject) => {
      if (!signal) {
        reject(new Error('Expected a replay request signal.'));
        return;
      }
      const abort = (): void => {
        abortCount += 1;
        reject(new DOMException('Replay request was cancelled.', 'AbortError'));
      };
      if (signal.aborted) abort();
      else signal.addEventListener('abort', abort, { once: true });
    });
  };

  try {
    const replay = new ReplayChat(
      { channelSlug: 'apex', startedAt: Date.parse('2026-08-08T17:00:00Z'), offsetSeconds: 0 },
      987,
      new AbortController().signal,
    );
    const pending = replay.getMessages(300, true);
    replay.cancelPendingRequests();

    await assert.rejects(pending, (error: unknown) => error instanceof Error && error.name === 'AbortError');
    assert.equal(abortCount, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('merges chronological chat history without overwriting live messages', () => {
  const older = parseLiveChatMessage('ChatMessageEvent', {
    ...createMessage('older', 'Older'),
    created_at: '2026-08-08T17:00:00Z',
  });
  const newer = parseLiveChatMessage('ChatMessageEvent', {
    ...createMessage('newer', 'Newer'),
    created_at: '2026-08-08T19:00:00Z',
  });
  const live = parseLiveChatMessage('ChatMessageEvent', {
    ...createMessage('live-during-history', 'Live'),
    created_at: '2026-08-08T20:00:00Z',
  });
  assert.ok(older);
  assert.ok(newer);
  assert.ok(live);

  const items = mergeChatHistory([newer, older], createChatFeed([newer, live]));

  assert.deepEqual(
    items.map((item) => item.id),
    ['older', 'newer', 'live-during-history'],
  );
});

test('filters persisted moderation removals from refreshed chat history', () => {
  const deleted = parseLiveChatMessage('ChatMessageEvent', createMessage('deleted', 'Deleted'));
  const banned = parseLiveChatMessage('ChatMessageEvent', {
    ...createMessage('banned', 'Banned'),
    sender: { ...createMessage('banned', 'Banned').sender, username: 'BlockedUser' },
  });
  const returned = parseLiveChatMessage('ChatMessageEvent', {
    ...createMessage('returned', 'After unban'),
    created_at: '2026-08-08T18:00:02Z',
    sender: { ...createMessage('returned', 'After unban').sender, username: 'BlockedUser' },
  });
  const visible = parseLiveChatMessage('ChatMessageEvent', createMessage('visible', 'Visible'));
  assert.ok(deleted);
  assert.ok(banned);
  assert.ok(returned);
  assert.ok(visible);

  const messages = filterModeratedMessages(
    [deleted, banned, returned, visible],
    [
      {
        key: 'channel:message:deleted',
        channelSlug: 'channel',
        kind: 'message',
        target: 'deleted',
        performedAt: null,
      },
      {
        key: 'channel:user:blockeduser',
        channelSlug: 'channel',
        kind: 'user',
        target: 'blockeduser',
        performedAt: Date.parse('2026-08-08T18:00:01Z'),
      },
    ],
  );

  assert.deepEqual(
    messages.map((message) => message.id),
    ['returned', 'visible'],
  );
});

test('preserves inline messages while applying moderator-only presentation state', () => {
  const first = parseLiveChatMessage('ChatMessageEvent', createMessage('first', 'first message'));
  const second = parseLiveChatMessage('ChatMessageEvent', createMessage('second', 'second message'));
  assert.ok(first);
  assert.ok(second);

  const deleted = setMessageModeration(createChatFeed([first, second]), first.id, 'deleted');
  assert.equal(deleted.length, 2);
  assert.equal(deleted[0]?.kind === 'message' ? deleted[0].message.moderationState : null, 'deleted');

  const timedout = setUserModeration(deleted, first.sender.id, 'timedout');
  assert.equal(timedout[0]?.kind === 'message' ? timedout[0].message.moderationState : null, 'deleted');
  assert.equal(timedout[1]?.kind === 'message' ? timedout[1].message.moderationState : null, 'timedout');

  const restored = applyModerationEvent(timedout, {
    kind: 'untimeout',
    id: 'untimeout-apex',
    username: 'Apex',
    moderator: 'Mod',
  });
  assert.equal(restored[0]?.kind === 'message' ? restored[0].message.moderationState : null, 'deleted');
  assert.equal(restored[1]?.kind === 'message' ? restored[1].message.moderationState : null, 'timedout');
  assert.equal(restored[1]?.kind === 'message' ? restored[1].message.moderationActive : null, false);

  const banned = applyModerationEvent(restored, {
    kind: 'ban',
    id: 'ban-apex',
    username: 'Apex',
    moderator: 'Mod',
  });
  assert.equal(banned[0]?.kind === 'message' ? banned[0].message.moderationState : null, 'deleted');
  assert.equal(banned[1]?.kind === 'message' ? banned[1].message.moderationState : null, 'banned');
  assert.equal(banned[1]?.kind === 'message' ? banned[1].message.moderationActive : null, true);
});

test('shows moderation events only to moderators or opted-in viewers', (): void => {
  const message = parseLiveChatMessage('ChatMessageEvent', createMessage('visible-message', 'Visible'));
  assert.ok(message);
  const items = [
    ...createChatFeed([message]),
    {
      kind: 'event' as const,
      id: 'timeout-viewer',
      event: {
        kind: 'timeout' as const,
        id: 'timeout-viewer',
        username: 'Viewer',
        moderator: 'Mod',
        duration: 600,
      },
    },
  ];

  assert.deepEqual(
    getVisibleChatFeed(items, false).map((item) => item.id),
    ['visible-message'],
  );
  assert.equal(getVisibleChatFeed(items, true), items);
});

test('formats moderation events as compact system messages', () => {
  assert.equal(
    formatModerationEvent({ kind: 'clear-prevented', id: 'clear-prevented-one' }),
    'Clear Chat Prevented By ZenX.',
  );
  assert.equal(
    formatModerationEvent({ kind: 'ban', id: 'ban-one', moderator: 'apex_tame', username: 'development_12' }),
    'apex_tame banned development_12.',
  );
  assert.equal(
    formatModerationEvent({ kind: 'timeout', id: 'timeout-one', moderator: 'Mod', username: 'Viewer', duration: 600 }),
    'Mod timed out Viewer for 10 minutes.',
  );
});

test('tokenizes Kick emotes without losing surrounding text', () => {
  assert.deepEqual(tokenizeChatMessage('hello [emote:123:Wave] chat'), [
    { kind: 'text', content: 'hello ' },
    { kind: 'emote', id: '123', name: 'Wave' },
    { kind: 'text', content: ' chat' },
  ]);
  assert.deepEqual(tokenizeChatMessage('[emote:123:Wave]  '), [{ kind: 'emote', id: '123', name: 'Wave' }]);
  assert.deepEqual(tokenizeChatMessage('[emote:123:Wave] \u200B'), [{ kind: 'emote', id: '123', name: 'Wave' }]);
  assert.deepEqual(tokenizeChatMessage('message with trailing line\n'), [
    { kind: 'text', content: 'message with trailing line' },
  ]);
  assert.deepEqual(tokenizeChatMessage('   '), []);
});

test('finds an unlocked emote after a completed input word', (): void => {
  const emote: ChatEmote = {
    id: 'yo',
    name: 'yo',
    imageUrl: 'https://cdn.7tv.app/emote/yo/2x.webp',
    provider: 'seventv',
    scope: 'channel',
    setName: 'Channel Emotes',
  };
  const emotes = new Map([[emote.name, emote]]);

  assert.equal(getTypedEmote('hello yo ', 9, emotes), emote);
  assert.equal(getTypedEmote('hello yo later', 9, emotes), emote);
  assert.equal(getTypedEmote('hello y ', 8, emotes), null);
  assert.equal(getTypedEmote('hello yo ', 9, new Map([[emote.name, { ...emote, locked: true }]])), null);
});

test('filters grouped emotes and tokenizes loaded provider names', () => {
  const channelEmote: ChatEmote = {
    id: 'one',
    name: 'Wave',
    imageUrl: 'https://cdn.7tv.app/emote/one/2x.webp',
    provider: 'seventv',
    scope: 'channel',
    setName: 'Apex 7TV Emotes',
    avatarUrl: 'https://example.com/apex.png',
  };
  const globalEmote: ChatEmote = {
    id: 'two',
    name: 'Smile',
    imageUrl: 'https://files.kick.com/emotes/two/fullsize',
    provider: 'kick',
    scope: 'global',
    setName: 'Kick Global Emotes',
  };
  const emotes = mergeEmotes([channelEmote], [globalEmote, channelEmote]);

  assert.equal(emotes.length, 2);
  const sevenTvSets = createEmoteSets(emotes, 'seventv', 'wav');
  assert.deepEqual(sevenTvSets[0]?.emotes, [channelEmote]);
  assert.equal(sevenTvSets[0]?.avatarUrl, channelEmote.avatarUrl);
  assert.deepEqual(
    createEmoteSets([globalEmote, channelEmote], 'all', '').map((set) => set.name),
    ['Apex 7TV Emotes', 'Kick Global Emotes'],
  );
  assert.deepEqual(tokenizeChatMessage('hello Wave', createEmoteMap(emotes)), [
    { kind: 'text', content: 'hello ' },
    { kind: 'emote', id: 'one', name: 'Wave', imageUrl: channelEmote.imageUrl },
  ]);
});

test('moves through the emote suggestion grid with every arrow key', () => {
  assert.equal(getSuggestionIndex(2, 8, 'ArrowLeft'), 1);
  assert.equal(getSuggestionIndex(2, 8, 'ArrowRight'), 3);
  assert.equal(getSuggestionIndex(2, 8, 'ArrowUp'), 0);
  assert.equal(getSuggestionIndex(2, 8, 'ArrowDown'), 4);
  assert.equal(getSuggestionIndex(0, 8, 'ArrowLeft'), 7);
});

test('opens emote suggestions from a partial word', () => {
  const emotes: ChatEmote[] = [
    {
      id: 'contains',
      name: 'FeelsSNTMan',
      imageUrl: 'contains.webp',
      provider: 'seventv',
      scope: 'channel',
      setName: 'Channel Emotes',
    },
    {
      id: 'starts',
      name: 'SNTWave',
      imageUrl: 'starts.webp',
      provider: 'kick',
      scope: 'global',
      setName: 'Global Emotes',
    },
    {
      id: 'locked',
      name: 'SNTLocked',
      imageUrl: 'locked.webp',
      provider: 'kick',
      scope: 'channel',
      setName: 'Channel Emotes',
      locked: true,
    },
  ];

  assert.equal(getQuickEmoteQuery('snt'), 'snt');
  assert.equal(getQuickEmoteQuery('hello snt'), 'snt');
  assert.equal(getQuickEmoteQuery('/ban snt'), 'snt');
  assert.equal(getQuickEmoteQuery(':snt'), null);
  assert.deepEqual(
    getMatchingEmotes(emotes, 'snt').map((emote) => emote.name),
    ['SNTWave', 'FeelsSNTMan'],
  );
});

test('recognizes command prefixes only at the start of an empty input', () => {
  assert.equal(getQuickCommandQuery('ban'), 'ban');
  assert.equal(getQuickCommandQuery('pred'), 'pred');
  assert.equal(getQuickCommandQuery('action'), 'action');
  assert.equal(getQuickCommandQuery('hello ban'), null);
  assert.equal(getQuickCommandQuery('unknown'), null);
  assert.equal(getQuickCommandQuery('/ban'), null);
});

test('parses safe bulk moderation commands and finds matching messages', () => {
  assert.deepEqual(parseActionArguments('ban "spam link"'), { action: 'ban', phrase: 'spam link' });
  assert.deepEqual(parseActionArguments('timeout repeated text'), {
    action: 'timeout',
    phrase: 'repeated text',
    timeoutMinutes: 10,
  });
  assert.deepEqual(parseActionArguments('timeout 45m repeated text'), {
    action: 'timeout',
    phrase: 'repeated text',
    timeoutMinutes: 45,
  });
  assert.deepEqual(parseActionArguments('timeout 2h "repeated text"'), {
    action: 'timeout',
    phrase: 'repeated text',
    timeoutMinutes: 120,
  });
  assert.equal(parseActionTimeout('30s'), null);
  assert.equal(parseActionTimeout('9999'), 9999);
  assert.equal(parseActionTimeout('7d'), 10080);
  assert.equal(parseActionTimeout('8d'), null);
  assert.equal(parseActionTimeout('1d'), 1440);
  assert.equal(parseActionTimeout('0m'), null);
  assert.equal(parseActionArguments('ban x'), null);
  assert.equal(parseActionArguments('unknown spam'), null);

  const messages = normalizeChatHistory([
    createMessage('one', 'This SPAM link is bad'),
    createMessage('two', 'normal message'),
  ]);
  const feed = messages.map((message) => ({ kind: 'message' as const, id: message.id, message }));
  assert.deepEqual(
    getActionMessages(feed, 'spam link').map((message) => message.id),
    ['one'],
  );
});

test('registers moderator-only ZenX commands', () => {
  assert.equal(findCustomCommand('/action ban spam')?.command.name, 'action');
  assert.equal(findCustomCommand('/action ban spam')?.argumentsText, 'ban spam');
  assert.deepEqual(filterCustomCommands('/ac', false), []);
  assert.deepEqual(
    filterCustomCommands('/ac', true).map((command) => command.name),
    ['action'],
  );
  assert.equal(findCustomCommand('/user @Apex'), null);
  assert.deepEqual(filterCustomCommands('/us', true), []);
  assert.equal(parseNativeUserCommand('/user @Apex'), 'Apex');
  assert.equal(parseNativeUserCommand('/user Apex Tame'), null);
});

test('completes a uniquely matched or selected ZenX command with Tab', () => {
  const commands = filterCustomCommands('/act', true);
  assert.equal(getCustomCommandCompletion(commands, null, '/act')?.name, 'action');
  assert.equal(getCustomCommandCompletion(commands, 0, '/')?.name, 'action');
  assert.equal(getCustomCommandCompletion(commands, null, '/'), null);
});

test('highlights typed custom command arguments in the suggestion usage', () => {
  assert.deepEqual(getCustomCommandUsageParts('action <action> <pattern>', '/action delete spam links'), [
    { text: 'action', highlightLength: 6 },
    { text: ' ', highlightLength: 0 },
    { text: '<action>', highlightLength: 8 },
    { text: ' ', highlightLength: 0 },
    { text: '<pattern>', highlightLength: 9 },
  ]);
  assert.deepEqual(getCustomCommandUsageParts('action <action> <pattern>', '/action delete'), [
    { text: 'action', highlightLength: 6 },
    { text: ' ', highlightLength: 0 },
    { text: '<action>', highlightLength: 8 },
    { text: ' ', highlightLength: 0 },
    { text: '<pattern>', highlightLength: 0 },
  ]);
  assert.deepEqual(getCustomCommandUsageParts('action <action> <pattern>', '/action de sp'), [
    { text: 'action', highlightLength: 6 },
    { text: ' ', highlightLength: 0 },
    { text: '<action>', highlightLength: 8 },
    { text: ' ', highlightLength: 0 },
    { text: '<pattern>', highlightLength: 3 },
  ]);
  assert.deepEqual(getCustomCommandUsageParts('action <action> <pattern>', '/act'), [
    { text: 'action', highlightLength: 3 },
    { text: ' ', highlightLength: 0 },
    { text: '<action>', highlightLength: 0 },
    { text: ' ', highlightLength: 0 },
    { text: '<pattern>', highlightLength: 0 },
  ]);
});

test('replaces the complete Kick editor paragraph without emitting a second insertion', () => {
  let value = '/action /action';
  const selection: EditorSelection = {
    anchor: { key: 'text', offset: value.length, type: 'text' },
    focus: { key: 'text', offset: value.length, type: 'text' },
    insertNodes: (): void => undefined,
    insertText: (nextValue): void => {
      value += nextValue;
    },
    setTextNodeRange: (): void => undefined,
  };
  const paragraph: EditorElementNode = {
    clear: (): void => {
      value = '';
    },
    getFirstChild: (): EditorElementNode | null => null,
    selectStart: (): EditorSelection => selection,
  };
  const root: EditorElementNode = {
    clear: (): void => undefined,
    getFirstChild: (): EditorElementNode => paragraph,
    selectStart: (): EditorSelection => selection,
  };
  const editor: KickEditor = {
    _nodes: new Map(),
    _editorState: { _selection: selection, _nodeMap: new Map([['root', root]]) },
    focus: (callback): void => callback?.(),
    update: (callback): void => callback(),
  };

  replaceEditorText(editor, '/action ');
  assert.equal(value, '/action ');
});

test('treats user-card bans and timeouts as removable restrictions', () => {
  const message: UserCardMessage = {
    id: 'one',
    content: 'message',
    createdAt: '2026-08-08T18:00:00Z',
  };
  assert.equal(hasActiveUserModeration([message]), false);
  assert.equal(hasActiveUserModeration([{ ...message, moderationState: 'banned' }]), true);
  assert.equal(hasActiveUserModeration([{ ...message, moderationState: 'timedout' }]), true);
  assert.equal(hasActiveUserModeration([{ ...message, moderationState: 'banned', moderationActive: false }]), false);
});

test('keeps persisted user hides only while Kick reports active moderation', () => {
  assert.equal(readUserModerationActive({ data: { is_banned: true } }), true);
  assert.equal(readUserModerationActive({ data: { ban: { active: true } } }), true);
  assert.equal(readUserModerationActive({ data: { is_banned: false } }), false);
  assert.equal(readUserModerationActive(null), false);
});

test('uses concise Kick and 7TV emote set headings', () => {
  assert.equal(formatKickSetName('global', 'Global Emotes', 'Apex', 'global'), 'Global');
  assert.equal(formatKickSetName('emoji', 'Emoji Emotes', 'Apex', 'global'), 'Emojis');
  assert.equal(formatKickSetName('collectibles', 'Collectibles', 'Apex', 'global'), 'Collectibles');
  assert.equal(formatKickSetName('42', 'Channel Emotes', 'Apex', 'channel'), 'Apex Emotes');
  assert.equal(formatSevenTvSetName('Apex', 'channel'), 'Apex 7TV Emotes');
  assert.equal(formatSevenTvSetName('Apex', 'global'), 'Global Emotes');
});

test('keeps Kick username colors unless a 7TV paint is active', () => {
  assert.equal(sevenTvColorToRgba(0xff0000ff), 'rgba(255, 0, 0, 1.000)');
  assert.deepEqual(createSevenTvUsernameStyle('#ff4da6', { paint: null, badge: null }), {
    color: '#ff4da6',
  });

  const style = createSevenTvUsernameStyle('#ffffff', {
    badge: null,
    paint: {
      id: 'paint',
      name: 'Gradient',
      function: 'LINEAR_GRADIENT',
      color: null,
      angle: 45,
      shape: '',
      image_url: '',
      repeat: false,
      stops: [
        { at: 0, color: 0xff0000ff },
        { at: 1, color: 0x0000ffff },
      ],
      shadows: [],
    },
  });

  assert.equal(style.backgroundImage, 'linear-gradient(45deg, rgba(255, 0, 0, 1.000) 0%, rgba(0, 0, 255, 1.000) 100%)');
  assert.equal(style.WebkitTextFillColor, 'transparent');
});

test('sorts usable emotes before locked ones and filters subscribed channels', () => {
  const locked: ChatEmote = {
    id: 'locked',
    name: 'Alpha',
    imageUrl: 'https://example.com/locked.png',
    provider: 'kick',
    scope: 'channel',
    setName: 'Apex Emotes',
    subscriberOnly: true,
    locked: true,
  };
  const usable: ChatEmote = { ...locked, id: 'usable', name: 'Zulu', locked: false };
  const subscribed: ChatEmote = {
    ...usable,
    id: 'other',
    name: 'Other',
    scope: 'other-channel',
    setName: 'Other Emotes',
  };

  assert.deepEqual(
    createEmoteSets([locked, usable], 'channel', '')[0]?.emotes.map((emote) => emote.id),
    ['usable', 'locked'],
  );
  assert.deepEqual(
    createEmoteSets([locked, usable, subscribed], 'other', '')[0]?.emotes.map((emote) => emote.id),
    ['other'],
  );
});

test('loads authenticated channel and subscribed emote collections', async () => {
  const originalFetch = globalThis.fetch;
  captureKickAuthorization('emote-test-token');
  let emotesAuthorization: string | null = null;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    let body: unknown = {};

    if (url.endsWith('/emotes/apex')) {
      emotesAuthorization = new Headers(init?.headers).get('Authorization');
      body = [
        {
          id: 10,
          name: 'Apex',
          user: { username: 'Apex', profile_pic: '/apex.png' },
          emotes: [
            { id: 1, channel_id: 10, name: 'SubOnly', subscribers_only: true },
            { id: 2, channel_id: 10, name: 'LockedOnly', subscribers_only: true },
          ],
        },
        {
          id: 30,
          name: 'Elsewhere',
          user: { username: 'Elsewhere', profile_pic: '/elsewhere.png' },
          emotes: [{ id: 4, channel_id: 30, name: 'ElsewhereEmote', subscribers_only: true }],
        },
      ];
    } else if (url.endsWith('/channels/apex/me')) {
      body = { subscription: { id: 50 } };
    } else if (url.endsWith('/api/v1/channels/apex')) {
      body = { user: { profile_pic: 'https://example.com/channel-avatar.webp' } };
    } else if (url.endsWith('/users/KICK/100')) {
      body = {
        username: 'Apex',
        user: { avatar_url: 'https://cdn.7tv.app/seventv-avatar.webp' },
        emote_set: { id: 'apex-set', emotes: [{ name: 'SevenWave', data: { id: 'seven-wave' } }] },
      };
    } else if (url.includes('/emote-sets/global') || url.includes('/users/KICK/')) {
      body = {};
    } else if (url.endsWith('/emotes/kick')) {
      body = [];
    }

    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const signal = new AbortController().signal;
    const result = await getEmotesWithContext('apex', 10, 100, signal);
    const current = result.emotes;

    assert.equal(result.seventvSetId, 'apex-set');
    assert.equal(current.find((emote) => emote.name === 'SubOnly')?.locked, undefined);
    assert.equal(current.find((emote) => emote.name === 'LockedOnly')?.locked, undefined);
    assert.deepEqual(
      createEmoteSets(current, 'channel', '').map((set) => set.name),
      ['Apex 7TV Emotes', 'Apex Emotes'],
    );
    assert.deepEqual(
      createEmoteSets(current, 'other', '').map((set) => set.name),
      ['Elsewhere Emotes'],
    );
    assert.equal(
      createEmoteSets(current, 'channel', '').find((set) => set.name === 'Apex 7TV Emotes')?.avatarUrl,
      'https://example.com/channel-avatar.webp',
    );
    assert.equal(emotesAuthorization, 'Bearer emote-test-token');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('locks current-channel subscriber emotes without a Kick subscription', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.endsWith('/emotes/apex')) {
      return Response.json([
        {
          id: 10,
          slug: 'apex',
          emotes: [{ id: 1, channel_id: 10, name: 'SubOnly', subscribers_only: true }],
        },
      ]);
    }
    if (url.endsWith('/channels/apex/me')) return Response.json({ subscription: null });
    return Response.json({});
  };

  try {
    const result = await getEmotesWithContext('apex', 10, 100, new AbortController().signal);
    assert.equal(result.emotes.find((emote) => emote.name === 'SubOnly')?.locked, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('builds responsive 7TV sources for the Kick input renderer', () => {
  assert.equal(
    getSevenTvSrcSet('https://cdn.7tv.app/emote/one/2x.webp'),
    'https://cdn.7tv.app/emote/one/1x.webp 1x, https://cdn.7tv.app/emote/one/2x.webp 2x, https://cdn.7tv.app/emote/one/4x.webp 4x',
  );
});

test('parses and applies live 7TV emote set updates', () => {
  const context = {
    channelSlug: 'apex',
    setId: 'set-one',
    setName: 'Apex 7TV Emotes',
    avatarUrl: 'https://example.com/apex.webp',
  };
  const added = parseSeventvEmoteUpdates(
    {
      op: 0,
      s: 42,
      d: {
        type: 'emote_set.update',
        body: {
          id: 'set-one',
          actor: { display_name: 'Editor' },
          pushed: [{ key: 'emotes', value: { name: 'Wave', data: { id: 'wave-id' } } }],
          pulled: [],
        },
      },
    },
    context,
  );

  assert.equal(added.length, 1);
  assert.equal(added[0]?.action, 'added');
  assert.equal(added[0]?.actor, 'Editor');
  assert.equal(added[0]?.emote.imageUrl, 'https://cdn.7tv.app/emote/wave-id/2x.webp');
  assert.deepEqual(applySeventvEmoteUpdate([], added[0]!), [added[0]!.emote]);

  const removed = parseSeventvEmoteUpdates(
    {
      op: 0,
      s: 43,
      d: {
        type: 'emote_set.update',
        body: {
          id: 'set-one',
          pushed: [],
          pulled: [{ key: 'emotes', old_value: { name: 'Wave', data: { id: 'wave-id' } } }],
        },
      },
    },
    context,
  );

  assert.equal(removed[0]?.action, 'removed');
  assert.deepEqual(applySeventvEmoteUpdate([added[0]!.emote], removed[0]!), []);
});

test('finds user card roles in Kick community responses', () => {
  const sender = createMessage('role-user', '').sender!;
  assert.equal(responseHasUserRole({ data: { moderator: sender } }, 'moderator', sender), true);
  assert.equal(responseHasUserRole({ data: { vips: [{ id: 99, username: 'Other' }, sender] } }, 'vip', sender), true);
  assert.equal(responseHasUserRole({ data: [sender] }, 'og', sender), true);
  assert.equal(responseHasUserRole({ data: [] }, 'moderator', sender), false);
});

test('merges user card messages chronologically without duplicates', () => {
  const messages = mergeUserCardMessages(
    [{ id: 'new', content: 'new', createdAt: '2026-08-08T18:02:00Z' }],
    [
      { id: 'old', content: 'old', createdAt: '2026-08-08T18:00:00Z' },
      { id: 'new', content: 'updated', createdAt: '2026-08-08T18:02:00Z', moderationState: 'deleted' },
    ],
  );
  assert.equal(messages[1]?.moderationState, 'deleted');

  assert.deepEqual(
    messages.map((message) => [message.id, message.content]),
    [
      ['old', 'old'],
      ['new', 'updated'],
    ],
  );
  assert.equal(getUserCardDateKey(messages[0]?.createdAt ?? ''), '2026-08-08');
});

test('loads older user card messages at the top and preserves the visible position', () => {
  assert.equal(shouldPrefetchOlderMessages(190, 256, true, false), true);
  assert.equal(shouldPrefetchOlderMessages(193, 256, true, false), false);
  assert.equal(shouldPrefetchOlderMessages(0, 256, false, false), false);
  assert.equal(shouldPrefetchOlderMessages(0, 256, true, true), false);
  assert.equal(getAnchoredScrollTop(12, 18, 178), 172);
  assert.equal(getAnchoredScrollTop(0, 4, 164), 160);
});

test('describes active and previous subscriptions without rendering zero', () => {
  const profile: UserCardProfile = {
    profileImageUrl: null,
    bannerImageUrl: null,
    accountCreatedAt: null,
    followedAt: null,
    subscribedAt: null,
    monthsSubscribed: 0,
    isSubscribed: false,
    isLive: false,
    banned: false,
  };

  assert.equal(getSubscriptionText(profile), null);
  assert.equal(getSubscriptionText({ ...profile, monthsSubscribed: 1 }), 'Previously subscribed for 1 month');
  assert.equal(getSubscriptionText({ ...profile, monthsSubscribed: 8 }), 'Previously subscribed for 8 months');
  assert.equal(getSubscriptionText({ ...profile, monthsSubscribed: 8, isSubscribed: true }), 'Subscribed for 8 months');
});

test('targets Kick gift checkout to the selected user', (): void => {
  const recipient = createMessage('gift-recipient', 'hello').sender!;
  assert.deepEqual(getGiftSubscriptionDialog('live', 100, 200, recipient), {
    type: 'gift',
    channelSlug: 'live',
    channelId: 100,
    chatroomId: 200,
    gift: {
      quantity: 1,
      tier: 1,
      recipient: { id: recipient.id, username: recipient.username },
    },
  });

  const button = renderToStaticMarkup(
    createElement(UserCardActions, {
      canGift: true,
      canManageRoles: false,
      giftLabel: `Gift a Sub to ${recipient.username}`,
      roles: { moderator: false, vip: false, og: false },
      busyRole: null,
      onGift: () => undefined,
      onToggleRole: () => undefined,
      onClose: () => undefined,
    }),
  );
  assert.doesNotMatch(button, />Gift a Sub</u);
  assert.match(button, new RegExp(`Gift a Sub to ${recipient.username}`, 'u'));

  const subscribed = renderToStaticMarkup(
    createElement(UserCardActions, {
      canGift: false,
      canManageRoles: false,
      giftLabel: `Gift a Sub to ${recipient.username}`,
      roles: { moderator: false, vip: false, og: false },
      busyRole: null,
      onGift: () => undefined,
      onToggleRole: () => undefined,
      onClose: () => undefined,
    }),
  );
  assert.doesNotMatch(subscribed, new RegExp(`Gift a Sub to ${recipient.username}`, 'u'));
});

test('closes the user card before queueing Kick gift checkout', (): void => {
  const recipient = createMessage('gift-recipient', 'hello').sender!;
  const calls: string[] = [];

  openGiftSubscriptionDialog(
    'live',
    100,
    200,
    recipient,
    () => calls.push('close'),
    () => calls.push('schedule'),
  );

  assert.deepEqual(calls, ['close', 'schedule']);
});

test('loads user card profile details and authenticated moderator message history', async () => {
  const originalFetch = globalThis.fetch;
  let historyAuthorization: string | null = null;
  captureKickAuthorization('user-history-token');
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    let body: unknown = {};

    if (url.includes('/api/v2/channels/live/users/Apex')) {
      body = {
        data: {
          profile_pic: 'https://example.com/apex.png',
          following_since: '2026-01-01T00:00:00Z',
          subscribed_for: 4,
          badges: [{ type: 'vip', text: 'VIP' }],
          badges_v2: [
            { name: 'Moderator', badge_type: 'moderator', image_url: 'https://example.com/mod.png', selected: true },
          ],
        },
      };
    } else if (url.endsWith('/api/v2/channels/apex')) {
      body = {
        banner_image: { url: 'https://example.com/banner.png' },
        livestream: { is_live: true },
      };
    } else if (url.includes('/messages?cursor=0')) {
      historyAuthorization = new Headers(init?.headers).get('Authorization');
      body = {
        data: {
          cursor: 25,
          messages: [{ id: 'message-one', content: 'hello', created_at: '2026-08-08T18:00:00Z' }],
        },
      };
    }

    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const signal = new AbortController().signal;
    const sender = createMessage('one', 'hello').sender!;
    const profile = await getUserCardProfile('live', sender, signal);
    const history = await getUserMessageHistory(100, sender.id, 0, signal);

    assert.equal(profile.profileImageUrl, 'https://example.com/apex.png');
    assert.equal(profile.bannerImageUrl, 'https://example.com/banner.png');
    assert.equal(profile.monthsSubscribed, 4);
    assert.equal(profile.isSubscribed, true);
    assert.equal(profile.isLive, true);
    assert.deepEqual(profile.badges, [{ type: 'vip', text: 'VIP' }]);
    assert.deepEqual(profile.badgesV2, [
      { name: 'Moderator', badge_type: 'moderator', image_url: 'https://example.com/mod.png', selected: true },
    ]);
    assert.equal(historyAuthorization, 'Bearer user-history-token');
    assert.deepEqual(history, {
      cursor: 25,
      messages: [{ id: 'message-one', content: 'hello', createdAt: '2026-08-08T18:00:00Z' }],
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('derives default badge registry keys from badge filenames', () => {
  assert.equal(getBadgeKeyFromPath('/Badges/BroadcasterBadge.tsx'), 'broadcaster');
  assert.equal(getBadgeKeyFromPath('/Badges/DefaultSubscriberBadge.tsx'), 'subscriber');
  assert.equal(getBadgeKeyFromPath('/Badges/OGBadge.tsx'), 'og');
  assert.equal(getBadgeKeyFromPath('/Badges/SubGifterBadge.tsx'), 'subgifter');
});

test('matches legacy badges with equivalent image badges', () => {
  const keys = getImageBadgeKeys([
    { name: 'Moderator', badge_type: 'badge', image_url: 'https://example.com/moderator.png' },
  ]);
  const legacyKeys = getBadgeLookupKeys({ type: 'moderator', text: 'Moderator' });

  assert.equal(
    legacyKeys.some((key) => keys.has(key)),
    true,
  );
});

test('shows selected badges by default and every badge when enabled', () => {
  const badges = [
    { name: 'Moderator', badge_type: 'badge', image_url: 'moderator.png', selected: true },
    { name: 'Founder', badge_type: 'badge', image_url: 'founder.png', selected: false },
  ];

  assert.deepEqual(getDisplayedImageBadges(badges, false), [badges[0]]);
  assert.deepEqual(getDisplayedImageBadges(badges, true), badges);
});

test('keeps subscriber level badges separate and selects the matching channel badge', () => {
  const levelBadge = {
    name: 'Level',
    badge_type: 'subscriber',
    image_url: 'https://example.com/level.png',
  };

  assert.equal(isSubscriberLevelBadge(levelBadge), true);
  assert.equal(isSubscriberLevelBadge({ ...levelBadge, badge_type: 'badge' }), true);
  assert.equal(getImageBadgeTooltip({ ...levelBadge, metadata: { level: 42 } }), 'Level - 42');
  assert.equal(getImageBadgeTooltip(levelBadge, 18), 'Level - 18');
  assert.equal(getTextBadgeTooltip({ type: 'sub_gifter', text: 'Sub Gifter', count: 35 }), 'Sub Gifter - 35');
  assert.equal(getTextBadgeTooltip({ type: 'channel_subscriber', text: '1 month' }), 'Subscriber - 1 month');
  assert.equal(getSubscriberMonths([{ type: 'channel_subscriber', text: '24 months' }]), 24);
  assert.equal(getLevelBadgeCount([{ type: 'level', text: '30' }]), 30);
  assert.equal(
    getSubscriberBadgeImage(
      [
        { id: 1, months: 1, imageUrl: 'https://example.com/one.png' },
        { id: 2, months: 12, imageUrl: 'https://example.com/twelve.png' },
      ],
      { type: 'channel_subscriber', text: '42 months' },
    ),
    'https://example.com/twelve.png',
  );
});

test('normalizes Kick badge aliases and image URLs', () => {
  assert.deepEqual(getBadgeLookupKeys({ type: 'channel_subscriber', text: '1 month' }), ['subscriber', '1month']);
  assert.deepEqual(getBadgeLookupKeys({ type: 'global_moderator', text: 'Moderator' }), ['moderator']);
  assert.equal(getBadgeImageUrl('//files.kick.com/badge.png'), 'https://files.kick.com/badge.png');
  assert.equal(getBadgeImageUrl('/images/badge.png'), 'https://kick.com/images/badge.png');
});

test('resolves channel and popout slugs', () => {
  assert.equal(getChannelSlug('/apex'), 'apex');
  assert.equal(getChannelSlug('/popout/apex/chat'), 'apex');
  assert.equal(getChannelSlug('/'), null);
});

test('tokenizes links and mentions into dedicated tokens', () => {
  assert.deepEqual(tokenizeChatMessage('visit https://kick.com @Apex'), [
    { kind: 'text', content: 'visit ' },
    { kind: 'link', url: 'https://kick.com', content: 'https://kick.com' },
    { kind: 'text', content: ' ' },
    { kind: 'mention', username: 'Apex', content: '@Apex' },
  ]);
});

test('indexes loaded chatters by username for mention colors and user cards', () => {
  const [message] = normalizeChatHistory([createMessage('mention-user', 'hello')]);
  assert.ok(message);

  const chatters = createChatterMap([{ kind: 'message', id: message.id, message }]);
  assert.equal(chatters.get('apex')?.identity.color, '#53fc18');
  assert.equal(chatters.get('APEX'), undefined);
});

test('adds Kick reply metadata to an outgoing chat message', () => {
  const body = addReplyMetadata(
    { content: 'response', metadata: { existing: true } },
    {
      messageId: 'parent-one',
      userId: 20,
      username: 'Apex',
      content: 'original',
      createdAt: '2026-08-08T18:00:00Z',
      color: '#53FC18',
    },
  );

  assert.equal(body.type, 'reply');
  assert.equal(body.thread_parent_id, 'parent-one');
  assert.deepEqual(body.metadata, {
    existing: true,
    original_message: { id: 'parent-one', content: 'original' },
    original_sender: { id: 20, username: 'Apex' },
    message_ref: (body.metadata as Record<string, unknown>).message_ref,
  });
});

test('parses Kick realtime publications and newline-delimited frames', () => {
  const events = parseRealtimeEvents(
    '{"id":1,"connect":{"client":"client-id"}}\n' +
      '{"push":{"channel":"chatrooms.42.v2","pub":{"data":{"event":"App\\\\Events\\\\ChatMessageEvent","data":"{\\"id\\":\\"one\\"}"},"tags":{"event":"App\\\\Events\\\\ChatMessageEvent"}}}}',
  );

  assert.deepEqual(events, [
    {
      channel: 'chatrooms.42.v2',
      event: { name: 'App\\Events\\ChatMessageEvent', data: { id: 'one' } },
    },
  ]);
});

test('parses Pusher chat events captured by the realtime bridge', (): void => {
  const events = parseRealtimeEvents(
    '{"event":"App\\\\Events\\\\ChatMessageEvent","channel":"chatrooms.42.v2","data":"{\\"id\\":\\"one\\"}"}',
  );

  assert.deepEqual(events, [
    {
      event: { name: 'App\\Events\\ChatMessageEvent', data: { id: 'one' } },
      channel: 'chatrooms.42.v2',
    },
  ]);
  assert.deepEqual(parseRealtimeEvents('{"event":"pusher:connection_established","data":"{}"}'), []);
});

test('parses and deduplicates live chat messages', () => {
  const source = createMessage('live', 'Live message');
  const message = parseLiveChatMessage('App\\Events\\ChatMessageEvent', source);

  assert.ok(message);
  const feed = createChatFeed([]);
  assert.equal(appendChatMessage(appendChatMessage(feed, message), message).length, 1);
});

test('normalizes inline AutoMod state and deletion events', () => {
  const autoModerated = parseLiveChatMessage('App\\Events\\ChatMessageEvent', {
    ...createMessage('auto-modded', 'Blocked message'),
    ai_moderated: true,
    violated_rules: [{ name: 'sexual_content' }, 'harassment'],
  });

  assert.deepEqual(autoModerated?.autoModeration, { rules: ['sexual_content', 'harassment'] });
  assert.equal(autoModerated?.moderationState, 'deleted');

  const update = getDeletedMessageUpdate({
    data: {
      message: { id: 'auto-modded' },
      isAiModerated: true,
      rules: [{ category: 'spam' }],
    },
  });
  assert.deepEqual(update, {
    messageId: 'auto-modded',
    deleted: true,
    autoModeration: { rules: ['spam'] },
  });

  assert.deepEqual(getDeletedMessageUpdate({ message: { id: 'regular-delete' } }), {
    messageId: 'regular-delete',
    deleted: true,
  });
});

test('applies AutoMod details while marking a feed message deleted', () => {
  const message = parseLiveChatMessage('ChatMessageEvent', createMessage('auto-modded', 'Blocked message'));
  assert.ok(message);

  const items = setMessageDeletion(createChatFeed([message]), message.id, { rules: ['spam'] });
  const updated = items[0]?.kind === 'message' ? items[0].message : null;
  assert.equal(updated?.moderationState, 'deleted');
  assert.deepEqual(updated?.autoModeration, { rules: ['spam'] });
});

test('keeps AutoMod deletions visible when inline details are disabled', () => {
  assert.equal(getVisibleModerationState('deleted', { rules: ['spam'] }, false), 'deleted');
  assert.equal(getVisibleModerationState('deleted', undefined, false), undefined);
  assert.equal(getVisibleModerationState('banned', undefined, true), 'banned');
  assert.equal(getVisibleModerationState('timedout', undefined, true), 'timedout');
});

test('normalizes subscription events', () => {
  assert.deepEqual(parseChatEvent('App\\Events\\SubscriptionEvent', { username: 'Apex', months: 3 }), {
    kind: 'sub',
    id: 'sub-Apex-{"username":"Apex","months":3}',
    username: 'Apex',
    months: 3,
  });
  assert.equal(parseChatEvent('App\\Events\\ChannelSubscriptionEvent', { username: 'Apex' }), null);
  assert.equal(parseChatEvent('App\\Events\\ChatMessageSentEvent', { user: { username: 'Apex' } }), null);
});

test('uses native subscription wording for first-time and returning subscribers', () => {
  const firstSubscription = renderToStaticMarkup(
    createElement(Subscription, {
      event: { kind: 'sub', id: 'sub-first', username: 'Apex', months: 1 },
    }),
  );
  const returningSubscription = renderToStaticMarkup(
    createElement(Subscription, {
      event: { kind: 'sub', id: 'sub-returning', username: 'Apex', months: 12 },
    }),
  );

  assert.match(firstSubscription, /Subscribed\./u);
  assert.match(firstSubscription, /first time subscribing to this community/u);
  assert.doesNotMatch(firstSubscription, /for.*month/u);
  assert.match(returningSubscription, /Subscribed\./u);
  assert.match(returningSubscription, /12<\/span> months subscribing to this community/u);
  assert.doesNotMatch(returningSubscription, /first time|subscribed for/u);
});

test('normalizes renewal celebrations separately from subscription events', () => {
  const sender = createMessage('sender', 'message').sender!;
  const celebrationPayload = {
    id: 'celebration-one',
    type: 'celebration',
    content: 'Two years!',
    created_at: '2026-08-13T12:00:00Z',
    sender,
    metadata: { celebration: { type: 'subscription_renewed', total_months: 24 } },
  };
  const celebration = parseChatEvent('App\\Events\\ChatMessageEvent', celebrationPayload);
  assert.deepEqual(celebration, {
    kind: 'celebration',
    id: 'celebration-one',
    username: 'Apex',
    months: 24,
    message: 'Two years!',
    sender,
  });
  assert.equal(parseLiveChatMessage('App\\Events\\ChatMessageEvent', celebrationPayload), null);
});

test('normalizes subscription gift variants and recipients', () => {
  assert.deepEqual(
    parseChatEvent('channel.subscription.gifts', {
      gifter: { username: 'Apex' },
      giftees: [{ username: 'One' }, { username: 'Two' }],
      gifted_total: 2,
      gifter_total: 8,
    }),
    {
      kind: 'gift',
      id: 'gift-Apex-{"gifter":{"username":"Apex"},"giftees":[{"username":"One"},{"username":"Two"}],"gifted_total":2,"gifter_total":8}',
      username: 'Apex',
      count: 2,
      total: 8,
      recipients: ['One', 'Two'],
    },
  );
  assert.deepEqual(
    parseChatEvent('GiftedSubscriptionsEvent', {
      gifterUsername: 'Apex',
      giftedTotal: 50,
      gifterTotal: 200,
      giftedUsers: [],
    }),
    {
      kind: 'gift',
      id: 'gift-Apex-{"gifterUsername":"Apex","giftedTotal":50,"gifterTotal":200,"giftedUsers":[]}',
      username: 'Apex',
      count: 50,
      total: 200,
      recipients: [],
    },
  );
});

test('normalizes moderation event actors and untimeout state', () => {
  assert.deepEqual(
    parseChatEvent('App\\Events\\UserBannedEvent', {
      id: 'timeout-one',
      user: { username: 'Viewer' },
      banned_by: { username: 'Mod' },
      permanent: false,
      duration: 10,
    }),
    { kind: 'timeout', id: 'timeout-timeout-one', username: 'Viewer', moderator: 'Mod', duration: 600 },
  );
  assert.deepEqual(
    parseChatEvent('App\\Events\\UserUnbannedEvent', {
      id: 'unban-one',
      user: { username: 'Viewer' },
      unbanned_by: { username: 'Mod' },
      permanent: false,
    }),
    { kind: 'untimeout', id: 'untimeout-unban-one', username: 'Viewer', moderator: 'Mod' },
  );
});

test('normalizes KICKs, rewards, and nested raid events', () => {
  assert.deepEqual(
    parseChatEvent('KicksGifted', {
      event: 'KicksGifted',
      data: JSON.stringify({
        gift_transaction_id: 'gift-one',
        message: 'Great stream',
        sender: {
          id: 100,
          username: 'Apex',
          username_color: '#72ACED',
          profile_picture: 'https://files.kick.com/images/user/apex.webp',
        },
        gift: {
          gift_id: 'full_send',
          name: 'Full Send',
          amount: 250,
          type: 'BASIC',
          tier: 'BASIC',
          character_limit: 0,
          pinned_time: 0,
        },
        created_at: '2026-04-10T15:33:23.726534509Z',
      }),
    }),
    {
      kind: 'kicks',
      id: 'kicks-gift-one',
      username: 'Apex',
      usernameColor: '#72ACED',
      giftName: 'Full Send',
      amount: 250,
      message: 'Great stream',
      giftId: 'full_send',
      giftType: 'BASIC',
      tier: 'BASIC',
      pinnedTimeSeconds: 0,
    },
  );

  assert.equal(
    parseChatEvent('RewardRedeemedEvent', {
      username: 'Apex',
      reward_title: 'Hydrate',
      reward_background_color: '#53fc18',
    })?.kind,
    'reward',
  );
  assert.deepEqual(
    parseChatEvent('KicksGifted', {
      gift_transaction_id: 'gift-flex',
      sender: { username: 'Apex' },
      gift: {
        gift_id: 'flex',
        name: 'Flex',
        amount: 10000,
        type: 'HIGH',
        tier: 'gold',
        pinned_time: 600,
      },
      message: 'Welcome to the jungle!',
    }),
    {
      kind: 'kicks',
      id: 'kicks-gift-flex',
      username: 'Apex',
      usernameColor: '#ffffff',
      giftName: 'Flex',
      amount: 10000,
      message: 'Welcome to the jungle!',
      giftId: 'flex',
      giftType: 'HIGH',
      tier: 'gold',
      pinnedTimeSeconds: 600,
    },
  );
  assert.deepEqual(
    parseChatEvent('StreamHostEvent', {
      id: 'raid-one',
      host_username: 'Raider',
      number_viewers: 42,
    }),
    {
      kind: 'raid',
      id: 'raid-raid-one',
      username: 'Raider',
      viewers: 42,
    },
  );
  assert.equal(
    parseChatEvent('StreamHostedEvent', {
      user: { username: 'Raider' },
      message: { id: 'raid-one', numberOfViewers: 42 },
    }),
    null,
  );
});

test('keeps new chat items pending while the feed is paused', () => {
  const first = parseLiveChatMessage('ChatMessageEvent', createMessage('first', 'First'));
  const second = parseLiveChatMessage('ChatMessageEvent', createMessage('second', 'Second'));
  assert.ok(first);
  assert.ok(second);

  const pausedItems = createChatFeed([first]);
  const items = appendChatMessage(pausedItems, second);
  const visibleItems = getVisibleChatItems(items, pausedItems);

  assert.equal(visibleItems.length, 1);
  assert.equal(getPendingChatCount(items, visibleItems), 1);
});

test('tracks a moving chat bottom during smooth catch-up', () => {
  const firstFrame = getCatchUpScrollTop(0, 100, 250, 500);
  const movingBottomFrame = getCatchUpScrollTop(0, 140, 300, 500);

  assert.equal(firstFrame, 50);
  assert.equal(movingBottomFrame, 84);
  assert.equal(getCatchUpScrollTop(0, 140, 500, 500), 140);
  assert.equal(getCatchUpScrollTop(0, 140, 16, 0), 140);
});

test('preserves a paused chat window when the history limit trims its items', () => {
  const pausedItems = createChatFeed([
    parseLiveChatMessage('ChatMessageEvent', createMessage('paused-one', 'One'))!,
    parseLiveChatMessage('ChatMessageEvent', createMessage('paused-two', 'Two'))!,
  ]);
  const retainedItems = createChatFeed([
    parseLiveChatMessage('ChatMessageEvent', createMessage('new-one', 'New one'))!,
    parseLiveChatMessage('ChatMessageEvent', createMessage('new-two', 'New two'))!,
  ]);
  const scrollItems = preservePausedChatItems(retainedItems, pausedItems);
  const visibleItems = getVisibleChatItems(scrollItems, pausedItems);

  assert.deepEqual(
    visibleItems.map((item) => item.id),
    ['paused-one', 'paused-two'],
  );
  assert.equal(getPendingChatCount(scrollItems, visibleItems), 2);
});

test('keeps accepting new chat items while the display limit rolls the oldest out', () => {
  const items = createChatFeed([
    parseLiveChatMessage('ChatMessageEvent', createMessage('first', 'First'))!,
    parseLiveChatMessage('ChatMessageEvent', createMessage('second', 'Second'))!,
    parseLiveChatMessage('ChatMessageEvent', createMessage('third', 'Third'))!,
  ]);

  assert.deepEqual(
    retainChatItems(items, 2).map((item) => item.id),
    ['second', 'third'],
  );
});

test('reveals prepended VOD messages without releasing pending new messages', () => {
  const older = parseLiveChatMessage('ChatMessageEvent', createMessage('older-vod', 'Older'));
  const current = parseLiveChatMessage('ChatMessageEvent', createMessage('current-vod', 'Current'));
  const newer = parseLiveChatMessage('ChatMessageEvent', createMessage('newer-vod', 'Newer'));
  assert.ok(older);
  assert.ok(current);
  assert.ok(newer);

  const pausedItems = createChatFeed([current]);
  const items = createChatFeed([older, current, newer]);
  const visibleItems = getVisibleChatItems(items, pausedItems);

  assert.deepEqual(
    visibleItems.map((item) => item.id),
    ['older-vod', 'current-vod'],
  );
  assert.equal(getPendingChatCount(items, visibleItems), 1);
});

test('loads moderator access and the signed-in user once per request', async () => {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  const authorizations: Array<string | null> = [];
  captureKickAuthorization('test-token');
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    urls.push(url);
    authorizations.push(new Headers(init?.headers).get('Authorization'));
    const body = url.endsWith('/me') ? { data: { is_moderator: 1 } } : { data: { id: 42 } };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const access = await getModerationAccess('apex', new AbortController().signal);
    assert.deepEqual(access, { canModerate: true, broadcaster: false, userId: 42 });
    assert.equal(urls.length, 2);
    assert.deepEqual(authorizations, ['Bearer test-token', 'Bearer test-token']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('normalizes captured Kick authorization for authenticated API requests', async (): Promise<void> => {
  captureKickAuthorization('Bearer refreshed-token');
  assert.equal(await waitForKickAuthorization(), 'Bearer refreshed-token');
  assert.equal(
    readRequestAuthorization('https://kick.com/api/v1/user', { headers: { authorization: 'Bearer page-token' } }),
    'Bearer page-token',
  );
});

test('loads the settings profile with Kick authorization', async (): Promise<void> => {
  const originalFetch = globalThis.fetch;
  let requestAuthorization: string | null = null;
  captureKickAuthorization('profile-token');
  globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    requestAuthorization = new Headers(init?.headers).get('Authorization');
    return Response.json({ data: { id: 42, username: 'Apex_Tame', slug: 'apex-tame', profile_pic: 'avatar.webp' } });
  };

  try {
    const user = await getCurrentUser(new AbortController().signal);
    assert.equal(requestAuthorization, 'Bearer profile-token');
    assert.equal(user?.username, 'Apex_Tame');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('falls back to the alternate message deletion endpoint', async () => {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    urls.push(url);
    return new Response(null, { status: urls.length === 1 ? 404 : 204 });
  };

  try {
    await deleteMessage(10, 'message-one');
    assert.deepEqual(urls, [
      'https://kick.com/api/v2/chatrooms/10/messages/message-one',
      'https://kick.com/api/v2/messages/message-one',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('pins a message through the channel moderation endpoint', async (): Promise<void> => {
  const originalFetch = globalThis.fetch;
  let request: { body: string | null; method: string; url: string } | null = null;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    request = {
      body: typeof init?.body === 'string' ? init.body : null,
      method: init?.method ?? 'GET',
      url: String(input),
    };
    return new Response(null, { status: 204 });
  };

  try {
    await pinMessage('Apex Tame', 'message-one');
    assert.deepEqual(request, {
      body: JSON.stringify({ message_id: 'message-one', duration: 120 }),
      method: 'POST',
      url: 'https://kick.com/api/v2/channels/Apex%20Tame/pinned-message',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('unbans through the target-specific Kick endpoint', async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{ method: string; url: string }> = [];
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    requests.push({ method: init?.method ?? 'GET', url: String(input) });
    return new Response(null, { status: 204 });
  };

  try {
    await unbanUser('apex', 20, 'Viewer Name');
    assert.deepEqual(requests, [
      {
        method: 'DELETE',
        url: 'https://kick.com/api/v2/channels/apex/bans/Viewer%20Name',
      },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('cross-channel bans verify each target and skip the open channel', async (): Promise<void> => {
  const originalFetch = globalThis.fetch;
  const banUrls: string[] = [];
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    if (url.endsWith('/api/v1/user')) return Response.json({ data: { id: 42 } });
    if (url.endsWith('/channels/allowed/me')) return Response.json({ is_moderator: true });
    if (url.endsWith('/channels/blocked/me')) return Response.json({ is_moderator: false });
    if (init?.method === 'POST') {
      banUrls.push(url);
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 404 });
  };

  try {
    const results = await banUserAcrossChannels(['current', 'allowed', 'blocked', 'allowed'], 'current', 20, 'Viewer');
    assert.deepEqual(results, [
      { channelSlug: 'allowed', success: true },
      { channelSlug: 'blocked', success: false },
    ]);
    assert.deepEqual(banUrls, ['https://kick.com/api/v2/channels/allowed/bans']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('user-card cross bans include the open and saved moderated channels', async (): Promise<void> => {
  const originalFetch = globalThis.fetch;
  const banUrls: string[] = [];
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    if (url.endsWith('/api/v1/user')) return Response.json({ data: { id: 42 } });
    if (url.endsWith('/channels/current/me') || url.endsWith('/channels/allowed/me')) {
      return Response.json({ is_moderator: true });
    }
    if (init?.method === 'POST') {
      banUrls.push(url);
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 404 });
  };

  try {
    const results = await banUserInAllModeratedChannels(['allowed', 'current'], 'current', 20, 'Viewer');
    assert.deepEqual(results, [
      { channelSlug: 'allowed', success: true },
      { channelSlug: 'current', success: true },
    ]);
    assert.deepEqual(banUrls, [
      'https://kick.com/api/v2/channels/allowed/bans',
      'https://kick.com/api/v2/channels/current/bans',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('cross-channel timeouts use the selected duration and skip the open channel', async (): Promise<void> => {
  const originalFetch = globalThis.fetch;
  const timeoutRequests: Array<{ body: string; url: string }> = [];
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    if (url.endsWith('/api/v1/user')) return Response.json({ data: { id: 42 } });
    if (url.endsWith('/channels/allowed/me')) return Response.json({ is_moderator: true });
    if (init?.method === 'POST') {
      timeoutRequests.push({ body: String(init.body), url });
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 404 });
  };

  try {
    const results = await timeoutUserAcrossChannels(['current', 'allowed'], 'current', 20, 'Viewer', 30);
    assert.deepEqual(results, [{ channelSlug: 'allowed', success: true }]);
    assert.deepEqual(timeoutRequests, [
      {
        body: JSON.stringify({ banned_username: 'Viewer', duration: 30, permanent: false, reason: '' }),
        url: 'https://kick.com/api/v2/channels/allowed/bans',
      },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
