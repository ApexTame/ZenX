import assert from 'node:assert/strict';
import test from 'node:test';
import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { startModules } from '~/common/ModuleRunner';
import {
  database,
  getModuleSetting,
  previewModuleSetting,
  readModuleSetting,
  setModuleSetting,
  subscribeModuleSetting,
} from '~/db/database';
import { closeSettings, getSettingsOpen, openSettings, subscribeSettings } from '~/store/settings';
import { isSettingMessage, mergeStoredModuleSetting, parseStoredModuleSettings } from '~/common/settingMessages';

test('registers the persistent ZenX data tables', (): void => {
  assert.deepEqual(database.tables.map((table) => table.name).sort(), [
    'favoriteEmotes',
    'keywordRules',
    'moderatedChannels',
    'moderationHides',
    'moduleSettings',
    'updateState',
    'vodProgress',
  ]);
});

test('keeps extension-owned module settings valid across browser reloads', (): void => {
  const stored = mergeStoredModuleSetting({ existing: true, invalid: null }, 'timestamp-format', '24-hour');

  assert.deepEqual(stored, { existing: true, 'timestamp-format': '24-hour' });
  assert.deepEqual(parseStoredModuleSettings(stored), stored);
  assert.equal(
    isSettingMessage({ type: 'settings-update', id: 'timestamp-format', value: '24-hour' }, 'settings-update'),
    true,
  );
});

test('restores loaded module settings from the database snapshot', async (): Promise<void> => {
  let active = false;
  await setModuleSetting('startup-module', true);
  assert.equal(await getModuleSetting('startup-module'), true);

  const stop = startModules({
    'startup-module': DefineModule('TOGGLE', {
      category: [Categorys.General, 'General'],
      label: 'Startup module',
      description: 'Startup module',
      defaultValue: false,
      effect: (enabled): void => {
        active = enabled;
      },
    }),
  });

  assert.equal(active, true);
  stop();
});

test('notifies module subscribers only when a setting changes', async (): Promise<void> => {
  const values: Array<boolean | number | string> = [];
  const unsubscribe = subscribeModuleSetting('synced-module', (value): void => {
    values.push(value);
  });

  previewModuleSetting('synced-module', 25);
  await setModuleSetting('synced-module', true);
  await setModuleSetting('synced-module', true);
  await setModuleSetting('synced-module', false);

  assert.deepEqual(values, [true, false]);
  unsubscribe();
});

test('previews module effects without persisting the draft value', (): void => {
  let value = 1;
  const stop = startModules({
    'preview-module': DefineModule('SLIDER', {
      category: [Categorys.General, 'General'],
      label: 'Preview module',
      description: 'Preview module',
      defaultValue: 1,
      options: { min: 1, max: 3, step: 1 },
      effect: (nextValue): void => {
        value = nextValue;
      },
    }),
  });

  previewModuleSetting('preview-module', 2);
  assert.equal(value, 2);
  assert.notEqual(readModuleSetting('preview-module'), 2);
  stop();
});

test('notifies subscribers when Settings visibility changes', (): void => {
  closeSettings();
  let notifications = 0;
  const unsubscribe = subscribeSettings((): void => {
    notifications += 1;
  });

  openSettings();
  assert.equal(getSettingsOpen(), true);
  closeSettings();
  assert.equal(getSettingsOpen(), false);
  assert.equal(notifications, 2);

  unsubscribe();
});
