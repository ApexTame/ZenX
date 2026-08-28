import assert from 'node:assert/strict';
import test from 'node:test';
import { Categorys } from '~/app/settings/settings';
import { parseCopiedEmote } from './quickCopy';
import { Module } from './quickCopyModule';

test('parses Kick and 7TV emote images for editor insertion', (): void => {
  assert.deepEqual(parseCopiedEmote('Kappa', 'https://files.kick.com/emotes/123/fullsize'), {
    id: '123',
    name: 'Kappa',
    imageUrl: 'https://files.kick.com/emotes/123/fullsize',
    provider: 'kick',
    scope: 'global',
    setName: 'Kick',
  });
  assert.deepEqual(parseCopiedEmote('WidePeepo', 'https://cdn.7tv.app/emote/abc/2x.webp'), {
    id: 'abc',
    name: 'WidePeepo',
    imageUrl: 'https://cdn.7tv.app/emote/abc/2x.webp',
    provider: 'seventv',
    scope: 'global',
    setName: '7TV',
  });
});

test('ignores unsupported emote sources', (): void => {
  assert.equal(parseCopiedEmote('Unknown', 'https://example.com/emote.webp'), null);
});

test('exposes Quick Copy behavior as a select module', (): void => {
  assert.deepEqual(Module.category, [Categorys.Chat, 'Input']);
  assert.equal(Module.control, 'SELECT');
  assert.equal(Module.defaultValue, 'disabled');
  assert.deepEqual(
    Module.options.map((option) => option.value),
    ['disabled', 'emote-only', 'emote-text', 'text-only'],
  );
});
