import { version } from './vite.utils.ts';
import type { BrowserTarget } from './vite.utils.ts';

type FirefoxDataCollectionPermission =
  'authenticationInfo' | 'personalCommunications' | 'websiteActivity' | 'websiteContent';

interface ManifestBackground {
  service_worker?: string;
  scripts?: string[];
}

export interface ExtensionManifest {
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
  background: ManifestBackground;
  content_scripts: Array<{
    matches: string[];
    js: string[];
    run_at: 'document_start';
    world?: 'ISOLATED' | 'MAIN';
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

const kickMatches = ['https://kick.com/*', 'https://dashboard.kick.com/*'];

const icons = {
  16: 'icons/icon16.png',
  48: 'icons/icon48.png',
  128: 'icons/icon128.png',
};

export function createManifest(target: BrowserTarget, dev = false): ExtensionManifest {
  const manifest: ExtensionManifest = {
    manifest_version: 3,
    name: dev ? 'ZenX (Dev)' : 'ZenX',
    description: 'Improve your viewing experience on Kick with 7TV emotes, chat, moderation, and performance.',
    version,
    icons,
    action: {
      default_title: 'ZenX',
      default_icon: icons,
    },
    permissions: ['storage'],
    host_permissions: dev ? [...kickMatches, 'http://127.0.0.1/*'] : kickMatches,
    background: target === 'firefox' ? { scripts: ['background.js'] } : { service_worker: 'background.js' },
    content_scripts: [
      {
        matches: kickMatches,
        js: ['content.js'],
        run_at: 'document_start',
      },
      ...(dev && target === 'firefox'
        ? [
            {
              matches: kickMatches,
              js: ['dev-loader.js'],
              run_at: 'document_start' as const,
              world: 'MAIN' as const,
            },
          ]
        : []),
    ],
    web_accessible_resources: [
      {
        resources: ['site.js', 'chunks/*.js', 'assets/*'],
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
