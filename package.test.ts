import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { getPackageOutputPath, getPackageTarget, getSourcePackageOutputPath } from './scripts/package.ts';

test('selects browser extension package targets from browser flags', (): void => {
  assert.equal(getPackageTarget([]), 'chrome');
  assert.equal(getPackageTarget(['--firefox']), 'firefox');
  assert.equal(getPackageTarget(['--chrome']), 'chrome');
  assert.equal(getPackageTarget(['--all']), 'all');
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
  assert.equal(getSourcePackageOutputPath(projectDirectory), resolve(projectDirectory, 'release', 'ZenX-source.zip'));
});

test('keeps extension entry scripts standalone for Firefox', (): void => {
  ['src/entry/Content.ts', 'src/entry/Background.ts'].forEach((path) => {
    const source = readFileSync(resolve(path), 'utf8');
    assert.doesNotMatch(source, /^\s*import\s/mu);
    assert.doesNotMatch(source, /chrome\.storage/u);
  });

  assert.doesNotMatch(readFileSync(resolve('src/entry/Background.ts'), 'utf8'), /\bimport\s*\(/u);
});

test('keeps DOM-based module preloading out of extension workers', (): void => {
  assert.match(readFileSync(resolve('vite.config.ts'), 'utf8'), /modulePreload:\s*false/u);
});

test('persists favorite emotes in the extension-owned database', (): void => {
  const background = readFileSync(resolve('src/entry/Background.ts'), 'utf8');
  const content = readFileSync(resolve('src/entry/Content.ts'), 'utf8');
  assert.match(background, /extensionDatabaseVersion = 6/u);
  assert.match(background, /favorite-emotes-read/u);
  assert.match(background, /favorite-emotes-update/u);
  assert.match(content, /zenx-favorite-emotes-sync/u);
  assert.match(content, /zenx-favorite-emotes-update/u);
});
