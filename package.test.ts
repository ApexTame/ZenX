import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { getPackageOutputPath, getPackageTarget } from './scripts/package.ts';

test('selects browser extension package targets from browser flags', (): void => {
  assert.equal(getPackageTarget([]), 'chrome');
  assert.equal(getPackageTarget(['--firefox']), 'firefox');
  assert.equal(getPackageTarget(['--chrome']), 'chrome');
});

test('places browser packages in the release directory', (): void => {
  const projectDirectory = resolve('project');
  assert.equal(
    getPackageOutputPath(projectDirectory, 'chrome'),
    resolve(projectDirectory, 'release', 'ZenX-chrome-mv3.zip'),
  );
  assert.equal(
    getPackageOutputPath(projectDirectory, 'firefox'),
    resolve(projectDirectory, 'release', 'ZenX-firefox-mv3.zip'),
  );
});

test('keeps extension entry scripts standalone for Firefox', (): void => {
  ['src/entry/Content.ts', 'src/entry/Background.ts'].forEach((path) => {
    assert.doesNotMatch(readFileSync(resolve(path), 'utf8'), /^\s*import\s/mu);
  });
});
