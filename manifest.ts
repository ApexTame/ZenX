import packageJson from './package.json' with { type: 'json' };

export type BrowserTarget = 'chromium' | 'firefox';

type FirefoxDataCollectionPermission =
  'authenticationInfo' | 'personalCommunications' | 'websiteActivity' | 'websiteContent';

interface ManifestBackground {
  service_worker?: string;
  scripts?: string[];
  type?: 'module';
}

interface ExtensionManifest {
  manifest_version: 3;
  name: string;
  description: string;
  version: string;
  icons: Record<string, string>;
  action: {
    default_title: string;
    default_icon: Record<string, string>;
  };
  permissions: string[];
  optional_permissions: string[];
  host_permissions: string[];
  optional_host_permissions?: string[];
  background: ManifestBackground;
  content_scripts: Array<{
    matches: string[];
    js: string[];
    css: string[];
    run_at: 'document_start';
  }>;
  web_accessible_resources: Array<{
    resources: string[];
    matches: string[];
  }>;
  browser_specific_settings?: {
    gecko: {
      data_collection_permissions: {
        required: FirefoxDataCollectionPermission[];
      };
      id: string;
      strict_min_version: string;
    };
    gecko_android: {
      strict_min_version: string;
    };
  };
}

const icons = {
  16: 'icons/icon16.png',
  48: 'icons/icon48.png',
  128: 'icons/icon128.png',
};

export function createManifest(target: BrowserTarget): ExtensionManifest {
  const kickMatches = ['https://kick.com/*', 'https://dashboard.kick.com/*'];
  const adMatches = [
    '*://*.2mdn.net/*',
    '*://adservice.google.com/*',
    '*://*.doubleclick.net/*',
    '*://*.googleadservices.com/*',
    '*://*.googlesyndication.com/*',
    '*://*.googletagservices.com/*',
    '*://imasdk.googleapis.com/*',
    '*://*.useinsider.com/*',
  ];
  const manifest: ExtensionManifest = {
    manifest_version: 3,
    name: 'ZenX',
    description: 'A Kick extension that provides a better experience.',
    version: packageJson.version,
    icons,
    action: {
      default_title: 'ZenX',
      default_icon: icons,
    },
    permissions: target === 'firefox' ? ['declarativeNetRequest'] : [],
    optional_permissions: target === 'firefox' ? [] : ['declarativeNetRequestWithHostAccess'],
    host_permissions: kickMatches,
    optional_host_permissions: adMatches,
    background:
      target === 'firefox'
        ? { scripts: ['entry/background.js'], type: 'module' }
        : { service_worker: 'entry/background.js', type: 'module' },
    content_scripts: [
      {
        matches: kickMatches,
        js: ['entry/content.js'],
        css: ['assets/style.css'],
        run_at: 'document_start',
      },
    ],
    web_accessible_resources: [
      {
        resources: ['modules/main.js', 'index.html', 'chunks/*.js', 'assets/*'],
        matches: kickMatches,
      },
    ],
  };

  if (target === 'firefox') {
    manifest.browser_specific_settings = {
      gecko: {
        data_collection_permissions: {
          required: ['authenticationInfo', 'personalCommunications', 'websiteActivity', 'websiteContent'],
        },
        id: 'zenx@zenx.dev',
        strict_min_version: '140.0',
      },
      gecko_android: {
        strict_min_version: '142.0',
      },
    };
  }

  return manifest;
}
