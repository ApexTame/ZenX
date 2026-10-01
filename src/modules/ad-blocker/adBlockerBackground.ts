import { consumeExtensionSetting, readExtensionSettings, writeExtensionSetting } from '~/db/extensionData';
import {
  AdBlockerPermission,
  AdBlockerPermissionPage,
  AdBlockerSettingId,
  AdRequestDomains,
} from '~/modules/ad-blocker/adBlockerConfig';
import { getAdBlockerPermissionRequest } from '~/modules/ad-blocker/adBlockerPermissions';
import { log } from '~/lib/logger';

const FirstAdBlockerRuleId = 31_001;
const RecoveryKey = '__ad-blocker-recovery';
let permissionWindowId: number | undefined;

class AdBlockerRulesTimeout extends Error {
  constructor() {
    super('The browser did not respond while updating ad blocking rules.');
  }
}

const AdRequestRules = AdRequestDomains.map((domain, index): chrome.declarativeNetRequest.Rule => ({
  id: FirstAdBlockerRuleId + index,
  priority: 1,
  action: { type: 'block' },
  condition: {
    urlFilter: `||${domain}^`,
    initiatorDomains: ['kick.com'],
    resourceTypes: ['sub_frame', 'script', 'image', 'xmlhttprequest', 'media', 'ping', 'other'],
  },
}));

async function updateAdBlockerRules(enabled: boolean): Promise<void> {
  if (!chrome.declarativeNetRequest) {
    if (enabled) throw new Error('AdBlocker permission is unavailable.');
    return;
  }
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: AdRequestRules.map((rule) => rule.id),
        addRules: enabled ? AdRequestRules : [],
      }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new AdBlockerRulesTimeout()), 2_000);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

export async function openAdBlockerPermission(): Promise<void> {
  if (permissionWindowId !== undefined) {
    try {
      await chrome.windows.update(permissionWindowId, { focused: true });
      return;
    } catch {
      permissionWindowId = undefined;
    }
  }
  const popup = await chrome.windows.create({
    url: chrome.runtime.getURL(AdBlockerPermissionPage),
    type: 'popup',
    width: 400,
    height: 300,
    focused: true,
  });
  permissionWindowId = popup?.id;
}

export async function reloadAdBlockerTabs(): Promise<void> {
  const tabs = await chrome.tabs.query({ url: ['https://kick.com/*', 'https://dashboard.kick.com/*'] });
  await Promise.allSettled(tabs.flatMap((tab) => (typeof tab.id === 'number' ? [chrome.tabs.reload(tab.id)] : [])));
}

export async function initializeAdBlocker(): Promise<boolean> {
  const recovering = (await consumeExtensionSetting(RecoveryKey)) === true;
  try {
    const enabled = await synchronizeAdBlocker();
    if (recovering) log.debug('AdBlocker activation recovered', { enabled });
    return enabled;
  } catch (error: unknown) {
    if (recovering) await setAdBlockerEnabled(false);
    throw error;
  } finally {
    if (recovering) await reloadAdBlockerTabs();
  }
}

async function clearRules(): Promise<void> {
  if (await chrome.permissions.contains({ permissions: [AdBlockerPermission] })) {
    await updateAdBlockerRules(false);
  }
}

export async function setAdBlockerEnabled(enabled: boolean): Promise<boolean> {
  if (!enabled) {
    try {
      await clearRules();
    } finally {
      await writeExtensionSetting(AdBlockerSettingId, false);
      await chrome.permissions.remove(getAdBlockerPermissionRequest());
    }
    return false;
  }

  if (!(await chrome.permissions.contains(getAdBlockerPermissionRequest()))) {
    await writeExtensionSetting(AdBlockerSettingId, false);
    throw new Error('AdBlocker needs browser permission before it can enable.');
  }
  try {
    await updateAdBlockerRules(true);
    await writeExtensionSetting(AdBlockerSettingId, true);
    return true;
  } catch (error: unknown) {
    if (error instanceof AdBlockerRulesTimeout) {
      log.warn('AdBlocker blocking API stalled; reloading ZenX once to finish enabling');
      await writeExtensionSetting(AdBlockerSettingId, true);
      await writeExtensionSetting(RecoveryKey, true);
      chrome.runtime.reload();
      return true;
    }
    await setAdBlockerEnabled(false);
    throw error;
  }
}

export async function synchronizeAdBlocker(): Promise<boolean> {
  const settings = await readExtensionSettings();
  const enabled =
    settings[AdBlockerSettingId] === true && (await chrome.permissions.contains(getAdBlockerPermissionRequest()));
  if (enabled) await updateAdBlockerRules(true);
  else await clearRules();
  if (settings[AdBlockerSettingId] !== enabled) await writeExtensionSetting(AdBlockerSettingId, enabled);
  // Startup must not revoke permissions granted by a request that is still completing.
  return enabled;
}
