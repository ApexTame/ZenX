import packageJson from './package.json' with { type: 'json' };
import { AdBlockerRulesetId } from './src/modules/ad-blocker/adBlockerConfig.js';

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
  host_permissions: string[];
  declarative_net_request: {
    rule_resources: { id: string; enabled: boolean; path: string }[];
  };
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

export function createManifest(target: BrowserTarget, development = false): ExtensionManifest {
  const kickMatches = ['https://kick.com/*', 'https://dashboard.kick.com/*'];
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
    permissions: ['declarativeNetRequest', 'storage'],
    host_permissions: development ? [...kickMatches, 'http://127.0.0.1/*'] : kickMatches,
    declarative_net_request: {
      rule_resources: [{ id: AdBlockerRulesetId, enabled: false, path: 'rules/ad-domains.json' }],
    },
    background:
      target === 'firefox'
        ? { scripts: ['entry/background.js'], type: 'module' }
        : { service_worker: 'entry/background.js', type: 'module' },
    content_scripts: [
      {
        matches: kickMatches,
        js: ['entry/content.js'],
        css: development ? [] : ['assets/style.css'],
        run_at: 'document_start',
      },
    ],
    web_accessible_resources: [
      {
        resources: ['modules/main.js', 'chunks/*.js', 'assets/*'],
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
