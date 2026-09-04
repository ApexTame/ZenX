import assert from 'node:assert/strict';
import test from 'node:test';
import { createManifest } from './manifest.ts';
import packageJson from './package.json' with { type: 'json' };
import { getBrowserTarget } from './vite.config.ts';

test('resolves explicit Chrome and Firefox Vite modes', (): void => {
  assert.equal(getBrowserTarget('chrome'), 'chromium');
  assert.equal(getBrowserTarget('chrome-dev'), 'chromium');
  assert.equal(getBrowserTarget('firefox'), 'firefox');
  assert.equal(getBrowserTarget('firefox-dev'), 'firefox');
  assert.throws(() => getBrowserTarget('production'), /Unsupported browser build mode/iu);
});

test('creates a Chromium service worker manifest', (): void => {
  const manifest = createManifest('chromium');

  assert.deepEqual(manifest.background, {
    service_worker: 'entry/background.js',
    type: 'module',
  });
  assert.equal(manifest.browser_specific_settings, undefined);
  assert.equal(manifest.version, packageJson.version);
  assert.deepEqual(manifest.permissions, []);
});

test('creates a Firefox background script manifest', (): void => {
  const manifest = createManifest('firefox');

  assert.deepEqual(manifest.background, {
    scripts: ['entry/background.js'],
    type: 'module',
  });
  assert.equal(manifest.browser_specific_settings?.gecko.strict_min_version, '140.0');
  assert.equal(manifest.browser_specific_settings?.gecko_android.strict_min_version, '142.0');
  assert.deepEqual(manifest.browser_specific_settings?.gecko.data_collection_permissions.required, [
    'authenticationInfo',
    'personalCommunications',
    'websiteActivity',
    'websiteContent',
  ]);
});

test('exposes the page script on Kick and the Kick dashboard', (): void => {
  const manifest = createManifest('chromium');

  assert.deepEqual(manifest.web_accessible_resources[0]?.resources, ['modules/main.js', 'chunks/*.js', 'assets/*']);
  assert.deepEqual(manifest.content_scripts[0], {
    matches: ['https://kick.com/*', 'https://dashboard.kick.com/*'],
    js: ['entry/realtime.js'],
    run_at: 'document_start',
    world: 'MAIN',
  });
  assert.deepEqual(manifest.content_scripts[1]?.matches, ['https://kick.com/*', 'https://dashboard.kick.com/*']);
  assert.deepEqual(manifest.host_permissions, ['https://kick.com/*', 'https://dashboard.kick.com/*']);
});
