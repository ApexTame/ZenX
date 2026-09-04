import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Categorys } from '~/app/settings/settings';
import {
  estimateVodDownloadBytes,
  formatVodDownloadBytes,
  formatVodDownloadTime,
  parseVodMasterPlaylist,
  parseVodMediaPlaylist,
  sanitizeVodFileName,
  selectVodSegments,
} from '~/common/vodDownload';
import { interceptVodPlayback, normalizeVodPlayback, vodPlayback } from '~/lib/vodPlayback';
import { Module } from '~/modules/vod-downloader/vodDownloaderModule';
import VodDownloaderPanel from '~/modules/vod-downloader/VodDownloaderPanel';

test('registers the VOD downloader under Video VODs', (): void => {
  assert.deepEqual(Module.category, [Categorys.Video, 'VODs']);
  assert.equal(Module.control, 'TOGGLE');
  assert.equal(Module.defaultValue, false);
});

test('renders the centered ZenX download controls with a duration slider', (): void => {
  const markup = renderToStaticMarkup(
    createElement(VodDownloaderPanel, {
      playback: {
        videoId: 'video-id',
        channelName: 'Apex',
        title: 'Late night stream',
        duration: 7_200,
        manifestUrl: 'https://web.kick.com/manifest.m3u8',
      },
      onClose: (): void => undefined,
    }),
  );

  assert.match(markup, /Download VOD/u);
  assert.match(markup, /MP4/u);
  assert.match(markup, /MP3/u);
  assert.doesNotMatch(markup, />TS</u);
  assert.match(markup, /Player-friendly MP4/u);
  assert.match(markup, /Full VOD/u);
  assert.match(markup, /From current time/u);
  assert.match(markup, /02:00:00 selected/u);
  assert.match(markup, /Download starts at 00:00:00/u);
  assert.match(markup, /Download ends at 02:00:00/u);
  assert.doesNotMatch(markup, /<video/u);
});

test('uses the current Kick sub UI surface for the downloader', (): void => {
  const styles = readFileSync(new URL('../../assets/Scss/modules/vod-downloader.scss', import.meta.url), 'utf8');

  assert.match(styles, /--zenx-vod-surface: var\(--edge-color-surface-bg-highest, #23272b\)/u);
  assert.match(styles, /--zenx-vod-surface-raised: color-mix/u);
  assert.doesNotMatch(styles, /--zenx-vod-surface(?:-raised|-highest)?: #(?:171a1c|232629|42474d)/u);
});

test('normalizes Kick VOD playback responses', (): void => {
  assert.deepEqual(
    normalizeVodPlayback({
      playback_url: { vod: 'https://web.kick.com/api/v1/stream/manifest.m3u8?init=signed' },
      video_session: {
        video_id: 'video-id',
        video_series: 'Apex',
        video_title: 'Late night stream',
        video_duration: 7_200,
      },
    }),
    {
      videoId: 'video-id',
      channelName: 'Apex',
      title: 'Late night stream',
      duration: 7_200,
      manifestUrl: 'https://web.kick.com/api/v1/stream/manifest.m3u8?init=signed',
    },
  );
  assert.equal(normalizeVodPlayback({ playback_url: { vod: '' } }), null);
});

test('captures Kick playback responses before the downloader is opened', async (): Promise<void> => {
  const responseBody = {
    playback_url: { vod: 'https://web.kick.com/api/v1/stream/manifest.m3u8?init=signed' },
    video_session: {
      video_id: 'captured-video',
      video_series: 'Apex',
      video_title: 'Captured stream',
      video_duration: 3_600,
    },
  };
  const pageWindow: Pick<Window, 'fetch'> = {
    fetch: async (): Promise<Response> => Response.json(responseBody),
  };

  interceptVodPlayback(pageWindow);
  await pageWindow.fetch('https://web.kick.com/api/v1/stream/captured-video/playback');
  await new Promise((resolve) => setTimeout(resolve));

  assert.equal(vodPlayback.getSnapshot()?.videoId, 'captured-video');
});

test('parses VOD qualities and media segments from Kick playlists', (): void => {
  const variants = parseVodMasterPlaylist(
    `#EXTM3U
#EXT-X-STREAM-INF:VIDEO="1080p60",RESOLUTION=1920x1080,FRAME-RATE=60.0,BANDWIDTH=8959665
0.m3u8
#EXT-X-STREAM-INF:VIDEO="720p60",RESOLUTION=1280x720,FRAME-RATE=60.0,BANDWIDTH=3422168
https://cdn.example/1.m3u8`,
    'https://cdn.example/master.m3u8',
  );

  assert.equal(variants.length, 2);
  assert.deepEqual(variants[0], {
    id: '1080p60-0',
    label: '1080p60',
    width: 1920,
    height: 1080,
    frameRate: 60,
    bandwidth: 8_959_665,
    playlistUrl: 'https://cdn.example/0.m3u8',
  });

  const segments = parseVodMediaPlaylist(
    `#EXTM3U
#EXTINF:12.5,
0.ts
#EXTINF:10,
https://media.example/1.ts
#EXT-X-ENDLIST`,
    variants[0]?.playlistUrl ?? '',
  );
  assert.deepEqual(segments, [
    { url: 'https://cdn.example/0.ts', duration: 12.5, start: 0, end: 12.5 },
    { url: 'https://media.example/1.ts', duration: 10, start: 12.5, end: 22.5 },
  ]);
  assert.deepEqual(selectVodSegments(segments, 12, 13), segments);
  assert.deepEqual(selectVodSegments(segments, 13, 20), [segments[1]]);
});

test('formats VOD download names, ranges, and estimated sizes', (): void => {
  assert.equal(formatVodDownloadTime(26_332), '07:18:52');
  assert.equal(sanitizeVodFileName(' Silent: wedding / stream? '), 'Silent wedding stream');
  assert.equal(formatVodDownloadBytes(estimateVodDownloadBytes({ bandwidth: 8_000_000 }, 60)), '57 MB');
  assert.equal(formatVodDownloadBytes(estimateVodDownloadBytes({ bandwidth: 8_000_000 }, 60, 'mp3')), '1.4 MB');
});
