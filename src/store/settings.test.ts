import assert from 'node:assert/strict';
import test from 'node:test';
import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { startModules } from '~/common/ModuleRunner';
import { database } from '~/db/idb';
import {
  getModuleSetting,
  previewModuleSetting,
  readModuleSetting,
  setModuleSetting,
  subscribeModuleSetting,
} from '~/db/moduleSettings';
import { isSettingPreviewActive } from '~/store/settingPreview';
import { closeSettings, getSettingsOpen, openSettings, subscribeSettings } from '~/store/settings';
import { isSettingMessage } from '~/common/settingMessages';

test('registers the persistent ZenX data tables', (): void => {
  assert.equal(database.verno, 13);
  assert.deepEqual(database.tables.map((table) => table.name).sort(), [
    'favoriteEmotes',
    'keywordRules',
    'moderatedChannels',
    'moderationHides',
    'moduleSettings',
    'vodProgress',
  ]);
});

test('validates extension-owned module setting messages', (): void => {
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
      category: [Categorys.Appearance, 'Colors'],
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
      category: [Categorys.Appearance, 'Colors'],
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

test('marks built-in module effects as previews while they run', (): void => {
  let previewActive = false;
  const stop = startModules({
    'preview-context-module': DefineModule('SLIDER', {
      category: [Categorys.Appearance, 'Colors'],
      label: 'Preview context module',
      description: 'Preview context module',
      defaultValue: 1,
      options: { min: 1, max: 3, step: 1 },
      effect: (): void => {
        previewActive = isSettingPreviewActive();
      },
    }),
  });

  previewModuleSetting('preview-context-module', 2);
  assert.equal(previewActive, true);
  assert.equal(isSettingPreviewActive(), false);
  stop();
});

test('keeps an active color effect mounted while previewing', (): void => {
  let applications = 0;
  let cleanups = 0;
  const stop = startModules({
    'persistent-color-preview': DefineModule('COLOR', {
      category: [Categorys.Appearance, 'Colors'],
      label: 'Persistent color preview',
      description: 'Persistent color preview',
      defaultValue: '#000000',
      effect: (): (() => void) => {
        applications += 1;
        return (): void => {
          cleanups += 1;
        };
      },
    }),
  });

  previewModuleSetting('persistent-color-preview', '#FFFFFF');
  assert.equal(applications, 2);
  assert.equal(cleanups, 0);
  stop();
  assert.equal(cleanups, 1);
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
