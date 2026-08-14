import assert from 'node:assert/strict';
import test from 'node:test';
import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { startModules } from '~/common/ModuleRunner';
import { database, getModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/database';
import { closeSettings, getSettingsOpen, openSettings, subscribeSettings } from '~/store/settings';

test('registers the persistent ZenX data tables', (): void => {
  assert.deepEqual(database.tables.map((table) => table.name).sort(), [
    'favoriteEmotes',
    'keywordRules',
    'moderatedChannels',
    'moderationHides',
    'moduleSettings',
    'updateState',
  ]);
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
      effect: (): void => {
        active = true;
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

  await setModuleSetting('synced-module', true);
  await setModuleSetting('synced-module', true);
  await setModuleSetting('synced-module', false);

  assert.deepEqual(values, [true, false]);
  unsubscribe();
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
