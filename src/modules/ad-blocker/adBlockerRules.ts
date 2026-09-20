export const AdBlockerSettingId = 'ad-blocker';

const FirstAdBlockerRuleId = 31_001;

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

export async function updateAdBlockerRules(enabled: boolean): Promise<void> {
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: AdRequestRules.map((rule) => rule.id),
    addRules: enabled ? AdRequestRules : [],
  });
}
