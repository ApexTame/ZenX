import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Categorys } from '~/app/settings/settings';
import {
  matchesFollowedChannel,
  normalizeFollowedChannelSlug,
} from '~/modules/sidebar-following-tools/followedChannelSearch';
import { getFollowedChannels, readFollowedChannel, readFollowedChannelsPage } from '~/lib/followedChannels';
import type { FollowedChannelsRequest } from '~/lib/followedChannels';
import { Module, ModuleId } from '~/modules/sidebar-following-tools/sidebarFollowingSearchModule';

test('places following search in the Sidebar settings group', () => {
  assert.deepEqual(Module.category, [Categorys.Layout, 'Sidebar']);
  assert.equal(Module.control, 'TOGGLE');
  assert.equal(ModuleId, 'sidebar-following-tools');
});

test('matches followed channels by display name or slug', () => {
  assert.equal(matchesFollowedChannel('Apex Tame', 'apex-tame', 'tame'), true);
  assert.equal(matchesFollowedChannel('Apex Tame', 'apex-tame', 'apex-'), true);
  assert.equal(matchesFollowedChannel('Apex Tame', 'apex-tame', 'pirate'), false);
  assert.equal(matchesFollowedChannel('Apex Tame', 'apex-tame', '  '), true);
  assert.equal(normalizeFollowedChannelSlug('/Apex-Tame/'), 'apex-tame');
});

test('reads live and offline followed channels from Kick responses', () => {
  assert.deepEqual(
    readFollowedChannel({
      channel_slug: 'acie',
      user_username: 'Acie',
      profile_picture: 'https://files.kick.com/acie.webp',
      is_live: false,
      viewer_count: 0,
    }),
    {
      categoryName: '',
      channelSlug: 'acie',
      isLive: false,
      profilePicture: 'https://files.kick.com/acie.webp',
      sessionTitle: '',
      showViewerCount: true,
      username: 'Acie',
      viewerCount: 0,
    },
  );
  assert.equal(readFollowedChannel({ channel_slug: '', user_username: 'Missing' }), null);
  assert.equal(readFollowedChannelsPage({ message: 'Unauthenticated.' }), null);
});

test('loads every followed channel page using Kick nextCursor', async () => {
  const urls: string[] = [];
  const request: FollowedChannelsRequest = async (url): Promise<Response> => {
    urls.push(url);
    const secondPage = new URL(url).searchParams.get('cursor') === '5';
    return new Response(
      JSON.stringify(
        secondPage
          ? {
              channels: [{ channel_slug: 'acie', user_username: 'Acie', is_live: false }],
              nextCursor: null,
            }
          : {
              channels: [{ channel_slug: 'live-user', user_username: 'LiveUser', is_live: true }],
              nextCursor: 5,
            },
      ),
      { status: 200 },
    );
  };

  const channels = await getFollowedChannels(new AbortController().signal, request);
  assert.deepEqual(
    channels.map((channel) => channel.channelSlug),
    ['live-user', 'acie'],
  );
  assert.equal(urls.length, 2);
  assert.equal(new URL(urls[0]).search, '');
  assert.equal(new URL(urls[1]).searchParams.get('cursor'), '5');
});

test('finishes an aborted followed channel request without an unhandled error', async () => {
  const controller = new AbortController();
  const request: FollowedChannelsRequest = async (_url, init): Promise<Response> =>
    new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
    });

  const channelsPromise = getFollowedChannels(controller.signal, request);
  controller.abort();

  assert.deepEqual(await channelsPromise, []);
});

test('mounts a React search row after Kick Drops navigation', () => {
  const mountSource = readFileSync(new URL('./mountSidebarFollowingSearch.tsx', import.meta.url), 'utf8');
  const featureSource = readFileSync(new URL('./SidebarFollowingFeature.tsx', import.meta.url), 'utf8');
  const componentSource = readFileSync(new URL('./SidebarFollowingSearch.tsx', import.meta.url), 'utf8');
  const resultsSource = readFileSync(new URL('./SidebarFollowingResults.tsx', import.meta.url), 'utf8');
  const channelSource = readFileSync(new URL('./SidebarFollowingChannel.tsx', import.meta.url), 'utf8');
  const hookSource = readFileSync(new URL('../../composables/useFollowedChannels.ts', import.meta.url), 'utf8');
  const styles = readFileSync(
    new URL('../../assets/Scss/modules/sidebar-following-search.scss', import.meta.url),
    'utf8',
  );

  assert.match(mountSource, /a\[data-testid="sidebar-drops"\]/u);
  assert.match(mountSource, /link\?\.closest\('li'\)/u);
  assert.match(mountSource, /insertAdjacentElement\('afterend', host\)/u);
  assert.match(featureSource, /createPortal/u);
  assert.match(hookSource, /getFollowedChannels\(signal\)/u);
  assert.match(mountSource, /!resultsHost\.contains\(anchor\)/u);
  assert.match(readFileSync(new URL('../../lib/followedChannels.ts', import.meta.url), 'utf8'), /kickApiRequest/u);
  assert.match(mountSource, /event\.ctrlKey/u);
  assert.match(mountSource, /event\.shiftKey/u);
  assert.match(mountSource, /input\.focus\(\)/u);
  assert.match(mountSource, /mutations\.some\(affectsSidebar\)/u);
  assert.match(mountSource, /host\.contains\(mutation\.target\)/u);
  assert.match(mountSource, /resultsHost\.contains\(mutation\.target\)/u);
  assert.doesNotMatch(mountSource, /new MutationObserver\(schedule\)/u);
  assert.match(componentSource, /placeholder="Search"/u);
  assert.match(styles, /height: 3rem;/u);
  assert.match(styles, /&::placeholder \{[\s\S]*var\(--ZenX-text-color-normal\)/u);
  assert.match(styles, /&:active \{[\s\S]*var\(--ZenX-background-highlight\)/u);
  assert.doesNotMatch(styles, /ZenX-player-menu-hover/u);
  assert.match(styles, /> small \{[\s\S]*font-size: 0\.75rem;[\s\S]*font-weight: 700;[\s\S]*line-height: 1\.5;/u);
  assert.match(styles, /zenx-sidebar-following-channel \{[\s\S]*height: 2\.75rem;[\s\S]*padding: 0 0\.375rem;/u);
  assert.match(styles, /zenx-sidebar-following-content/u);
  assert.match(styles, /zenx-sidebar-following-viewers \{[\s\S]*align-self: flex-start;[\s\S]*font-size: 0\.875rem;/u);
  assert.match(channelSource, /zenx-sidebar-following-content/u);
  assert.match(channelSource, /memo\(SidebarFollowingChannelComponent\)/u);
  assert.match(channelSource, /compactViewerCountFormatter/u);
  assert.match(styles, /zenx-sidebar-following-search-hidden[\s\S]*display: none !important;/u);
  assert.doesNotMatch(mountSource, /Show More|button\.click\(\)/u);
  assert.doesNotMatch(mountSource, /favorite/iu);
  assert.doesNotMatch(componentSource, /favorite/iu);
  assert.doesNotMatch(styles, /favorite/iu);
  assert.doesNotMatch(mountSource, /\.append(?:Child)?\(/u);
  assert.doesNotMatch(mountSource, /innerHTML|cloneNode/u);
  assert.doesNotMatch(resultsSource, /<svg/u);
  assert.match(channelSource, /assets\/Icons\/Kick\/OfflineIcon/u);
});
