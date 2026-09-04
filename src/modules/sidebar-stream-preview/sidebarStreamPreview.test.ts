import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Categorys } from '~/app/settings/settings';
import { SidebarStreamPreviewCard } from '~/modules/sidebar-stream-preview/SidebarStreamPreviewCard';
import {
  getSidebarChannelSlug,
  getSidebarPlayerUrl,
  getSidebarPreviewPosition,
  SidebarPreviewAudioSettingId,
} from '~/modules/sidebar-stream-preview/sidebarStreamPreview';
import { ModuleId, Modules } from '~/modules/sidebar-stream-preview/sidebarStreamPreviewModule';

test('places sidebar stream previews in the Sidebar settings group', () => {
  assert.deepEqual(Modules[ModuleId].category, [Categorys.Layout, 'Sidebar']);
  assert.equal(Modules[ModuleId].control, 'TOGGLE');
});

test('keeps preview audio optional and dependent on sidebar previews', () => {
  const audioModule = Modules[SidebarPreviewAudioSettingId];
  assert.equal(audioModule.control, 'TOGGLE');
  assert.equal(audioModule.defaultValue, false);
  assert.deepEqual(audioModule.disabledIf, { setting: ModuleId, equals: false });

  const props = {
    avatarUrl: '',
    channelName: 'Apex',
    detail: 'Just Chatting',
    position: { left: 252, top: 340 },
    slug: 'apex-tame',
    viewerCount: '86',
  };
  const mutedPreview = renderToStaticMarkup(createElement(SidebarStreamPreviewCard, { ...props, audioEnabled: false }));
  const audiblePreview = renderToStaticMarkup(
    createElement(SidebarStreamPreviewCard, { ...props, audioEnabled: true }),
  );

  assert.match(mutedPreview, /player\.kick\.com\/apex-tame\?muted=true&amp;autoplay=true/u);
  assert.match(audiblePreview, /player\.kick\.com\/apex-tame\?muted=false&amp;autoplay=true/u);
  assert.match(audiblePreview, /allow="autoplay"/u);
  assert.doesNotMatch(audiblePreview, /<video/u);
});

test('only previews Kick sidebar rows marked as live', () => {
  const source = readFileSync(new URL('./mountSidebarStreamPreview.tsx', import.meta.url), 'utf8');
  assert.match(source, /\.bg-green-500, \.ring-green-500/u);
  assert.match(source, /\[class\*="bg-kick-voltGreen"\]/u);
  assert.match(source, /!slug \|\| !isLiveSidebarChannel\(row\)/u);
});

test('keeps an open preview visible when chat messages scroll', () => {
  const source = readFileSync(new URL('./mountSidebarStreamPreview.tsx', import.meta.url), 'utf8');
  assert.match(source, /target\.contains\(activeRow\)/u);
  assert.match(source, /addEventListener\('scroll', handleScroll, true\)/u);
  assert.doesNotMatch(source, /addEventListener\('scroll', hide, true\)/u);
});

test('creates Kick embed URLs from sidebar channel slugs', () => {
  assert.equal(getSidebarChannelSlug('https://kick.com/apex-tame'), 'apex-tame');
  assert.equal(getSidebarChannelSlug('/anythingelse?ref=sidebar'), 'anythingelse');
  assert.equal(getSidebarChannelSlug('not a valid URL'), 'not%20a%20valid%20URL');
  assert.equal(getSidebarPlayerUrl('apex-tame', false), 'https://player.kick.com/apex-tame?muted=true&autoplay=true');
  assert.equal(getSidebarPlayerUrl('apex-tame', true), 'https://player.kick.com/apex-tame?muted=false&autoplay=true');
});

test('anchors previews beside expanded and collapsed rows without leaving the viewport', () => {
  const expanded = getSidebarPreviewPosition(
    { top: 425, right: 244, bottom: 469, left: 12, width: 232, height: 44 },
    1_070,
    952,
  );
  assert.deepEqual(expanded, { left: 252, top: 340 });

  const collapsed = getSidebarPreviewPosition(
    { top: 378, right: 44, bottom: 422, left: 12, width: 32, height: 44 },
    1_070,
    952,
  );
  assert.deepEqual(collapsed, { left: 52, top: 293 });

  const bottomEdge = getSidebarPreviewPosition(
    { top: 930, right: 244, bottom: 974, left: 12, width: 232, height: 44 },
    1_070,
    952,
  );
  assert.equal(bottomEdge.top, 730);
});
