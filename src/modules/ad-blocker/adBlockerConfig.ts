export const AdBlockerSettingId = 'ad-blocker';
export const AdBlockerPermissionPage = `index.html?permission=${AdBlockerSettingId}`;

export const AdRequestDomains = [
  '2mdn.net',
  'adservice.google.com',
  'doubleclick.net',
  'googleadservices.com',
  'googlesyndication.com',
  'googletagservices.com',
  'imasdk.googleapis.com',
  'useinsider.com',
];

export const AdBlockerOrigins = AdRequestDomains.map((domain) => `*://*.${domain}/*`);
export const AdBlockerPermission = 'declarativeNetRequestWithHostAccess';
