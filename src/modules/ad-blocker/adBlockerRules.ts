export const AdBlockerSettingId = 'ad-blocker';

const AdBlockerRuleId = 31_001;

const AdRequestDomains = [
  '2mdn.net',
  'adservice.google.com',
  'doubleclick.net',
  'googleadservices.com',
  'googlesyndication.com',
  'googletagservices.com',
  'imasdk.googleapis.com',
  'useinsider.com',
];

const AdRequestRules: chrome.declarativeNetRequest.Rule[] = [
  {
    id: AdBlockerRuleId,
    priority: 1,
    action: { type: 'block' },
    condition: {
      requestDomains: AdRequestDomains,
      initiatorDomains: ['kick.com'],
      resourceTypes: ['sub_frame', 'script', 'image', 'xmlhttprequest', 'media', 'ping', 'other'],
    },
  },
];

export async function updateAdBlockerRules(enabled: boolean): Promise<void> {
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [AdBlockerRuleId],
    addRules: enabled ? AdRequestRules : [],
  });
}
