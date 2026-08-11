import assert from 'node:assert/strict';
import test from 'node:test';
import { createManifest } from './manifest.ts';

test('creates a Chromium service worker manifest', (): void => {
  const manifest = createManifest('chromium');

  assert.deepEqual(manifest.background, {
    service_worker: 'entry/background.js',
    type: 'module',
  });
  assert.equal(manifest.browser_specific_settings, undefined);
});

test('creates a Firefox background script manifest', (): void => {
  const manifest = createManifest('firefox');

  assert.deepEqual(manifest.background, {
    scripts: ['entry/background.js'],
    type: 'module',
  });
  assert.equal(manifest.browser_specific_settings?.gecko.strict_min_version, '121.0');
});

test('exposes the page script only on Kick', (): void => {
  const manifest = createManifest('chromium');

  assert.deepEqual(manifest.web_accessible_resources[0]?.resources, ['modules/main.js', 'chunks/*.js', 'assets/*']);
  assert.deepEqual(manifest.content_scripts[0]?.matches, ['https://kick.com/*', 'https://*.kick.com/*']);
});
