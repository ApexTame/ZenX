import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Categorys } from '~/app/settings/settings';
import { getFavoriteEmotes, setFavoriteEmote, subscribeFavoriteEmotes } from '~/db/chatData';
import { getFavoriteQuickEmotes } from '~/modules/favorite-quick-emotes/favoriteQuickEmoteList';
import { Module } from '~/modules/favorite-quick-emotes/favoriteQuickEmotesModule';
import { createQuickEmoteMessage } from '~/modules/favorite-quick-emotes/sendFavoriteQuickEmote';
import type { ChatEmote } from '~/types/emotes';

const emotes: ChatEmote[] = [
  {
    id: 'wave',
    name: 'Wave',
    imageUrl: 'wave.webp',
    provider: 'kick',
    scope: 'global',
    setName: 'Global Emotes',
  },
  {
    id: 'party',
    name: 'Party',
    imageUrl: 'party.webp',
    provider: 'seventv',
    scope: 'channel',
    setName: 'Channel Emotes',
  },
  {
    id: 'locked',
    name: 'Locked',
    imageUrl: 'locked.webp',
    provider: 'kick',
    scope: 'channel',
    setName: 'Channel Emotes',
    locked: true,
  },
];

test('places Favorite Quick Emotes under Chat Emotes', (): void => {
  assert.deepEqual(Module.category, [Categorys.Chat, 'Emotes']);
  assert.equal(Module.defaultValue, false);
});

test('shows only available favorite emotes in name order', (): void => {
  const favorites = new Set(['kick:wave', 'seventv:party', 'kick:locked']);
  assert.deepEqual(
    getFavoriteQuickEmotes(emotes, favorites).map((emote) => emote.name),
    ['Party', 'Wave'],
  );
});

test('creates native Kick quick-emote messages without changing the editor', (): void => {
  assert.deepEqual(createQuickEmoteMessage(emotes[0], 'kick-message'), {
    content: '[emote:wave:Wave]',
    type: 'message',
    message_ref: 'kick-message',
  });
  assert.deepEqual(createQuickEmoteMessage(emotes[1], 'seventv-message'), {
    content: 'Party',
    type: 'message',
    message_ref: 'seventv-message',
  });
});

test('does not move focus to the chat input after sending', (): void => {
  const source = readFileSync(new URL('./FavoriteQuickEmotes.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\.focus\(/u);
});

test('mounts a dedicated ZenX bar before the chat input', (): void => {
  const source = readFileSync(new URL('./mountFavoriteQuickEmotes.tsx', import.meta.url), 'utf8');
  assert.match(source, /querySelector<HTMLElement>\('#chat-input-wrapper'\)/u);
  assert.match(source, /closest<HTMLElement>\('#chatroom-footer'\)/u);
  assert.match(source, /host\.insertBefore\(container, inputArea\)/u);
  assert.doesNotMatch(source, /getElementById\(['"]quick-emotes-holder['"]\)/u);
});

test('matches Kick native quick-emote dimensions', (): void => {
  const styles = readFileSync(
    new URL('../../assets/Scss/modules/_favorite-quick-emotes.scss', import.meta.url),
    'utf8',
  );
  assert.match(styles, /width: 28px;/u);
  assert.match(styles, /height: 28px;/u);
  assert.match(styles, /width: 24px;/u);
  assert.match(styles, /height: 24px;/u);
});

test('keeps sizing independent from Kick menu host changes', (): void => {
  const styles = readFileSync(
    new URL('../../assets/Scss/modules/_favorite-quick-emotes.scss', import.meta.url),
    'utf8',
  );
  const mountSource = readFileSync(new URL('./mountFavoriteQuickEmotes.tsx', import.meta.url), 'utf8');
  assert.match(styles, /^\.zenx-favorite-quick-emotes-root \{/mu);
  assert.match(mountSource, /mountPoint\?\.parentElement === host/u);
  assert.match(mountSource, /mountPoint\.nextElementSibling === inputArea/u);
});

test('keeps favorite emotes synchronized when IndexedDB is unavailable', async (): Promise<void> => {
  const key = 'kick:firefox-fallback';
  let updates = 0;
  const unsubscribe = subscribeFavoriteEmotes((): void => {
    updates += 1;
  });

  await setFavoriteEmote(key, true);
  assert.equal((await getFavoriteEmotes()).has(key), true);
  await setFavoriteEmote(key, false);
  assert.equal((await getFavoriteEmotes()).has(key), false);
  assert.equal(updates, 2);
  unsubscribe();
});

test('synchronizes favorites through the content-script bridge', (): void => {
  const source = readFileSync(new URL('../../db/chatData.ts', import.meta.url), 'utf8');
  assert.match(source, /zenx-favorite-emotes-update/u);
  assert.match(source, /zenx-favorite-emotes-sync/u);
});
