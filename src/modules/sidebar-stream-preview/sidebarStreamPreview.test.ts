import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Categorys } from '~/app/settings/settings';
import {
  formatSidebarPreviewViewerCount,
  getSidebarChannelSlug,
  getSidebarPreviewPosition,
  getSidebarPreviewUrl,
  readSidebarLiveChannel,
} from '~/modules/sidebar-stream-preview/sidebarStreamPreview';
import { Module } from '~/modules/sidebar-stream-preview/sidebarStreamPreviewModule';

test('places sidebar stream previews in the Sidebar settings group', () => {
  assert.deepEqual(Module.category, [Categorys.Layout, 'Sidebar']);
  assert.equal(Module.control, 'TOGGLE');
});

test('only accepts channels with a current livestream', () => {
  assert.deepEqual(readSidebarLiveChannel({ id: 42, livestream: { viewer_count: 86 } }), {
    channelId: 42,
    viewerCount: 86,
  });
  assert.equal(readSidebarLiveChannel({ id: 42, livestream: null }), null);
  assert.equal(readSidebarLiveChannel({ id: 42, livestream: { viewer_count: -1 } }), null);
});

test('matches Kick viewer-count formatting', () => {
  assert.equal(formatSidebarPreviewViewerCount(86), '86');
  assert.match(formatSidebarPreviewViewerCount(1_667), /^1\.7K$/iu);
});

test('requires Kick live markers before requesting a preview', () => {
  const source = readFileSync(new URL('./mountSidebarStreamPreview.tsx', import.meta.url), 'utf8');
  assert.match(source, /\.bg-green-500, \.ring-green-500/u);
  assert.match(source, /!slug \|\| !isLiveSidebarChannel\(row\)/u);
});

test('reads Kick channel slugs and creates the native preview URL', () => {
  assert.equal(getSidebarChannelSlug('https://kick.com/apex-tame'), 'apex-tame');
  assert.equal(getSidebarChannelSlug('/anythingelse?ref=sidebar'), 'anythingelse');
  assert.equal(getSidebarChannelSlug('not a valid URL'), 'not%20a%20valid%20URL');
  assert.equal(getSidebarPreviewUrl(49_590_063), 'https://web.kick.com/api/v1/channels/49590063/preview.mp4');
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
