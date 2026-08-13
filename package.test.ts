import assert from 'node:assert/strict';
import test from 'node:test';
import { getPackageTarget } from './scripts/package.ts';

test('selects browser extension package targets from supported command forms', (): void => {
  assert.equal(getPackageTarget([], {}), 'chrome');
  assert.equal(getPackageTarget(['--firefox'], {}), 'firefox');
  assert.equal(getPackageTarget(['--chrome'], {}), 'chrome');
  assert.equal(getPackageTarget(['--mode', 'firefox'], {}), 'firefox');
  assert.equal(getPackageTarget(['--mode', '--firefox'], {}), 'firefox');
  assert.equal(getPackageTarget(['--mode=chromium'], {}), 'chrome');
  assert.equal(getPackageTarget([], { npm_config_firefox: 'true' }), 'firefox');
});
