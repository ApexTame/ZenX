import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { toggleRootAppearance } from '~/store/rootAppearance';

// Keep the existing saved preference when renaming Better Sidebar.
export const ModuleId = 'better-sidebar';
const compactPreference = 'zenx.better-sidebar';

// Restore compact rows before settings finish loading.
try {
  toggleRootAppearance('zenx-compact-sidebar', localStorage.getItem(compactPreference) === 'true');
} catch {
  // The module setting still applies when browser storage is unavailable.
}

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Layout, 'Sidebar'],
  label: 'Compact Sidebar',
  description: 'Use compact channel rows in the sidebar.',
  defaultValue: false,
  effect: (enabled): void => {
    toggleRootAppearance('zenx-compact-sidebar', enabled);
    try {
      localStorage.setItem(compactPreference, String(enabled));
    } catch {
      // Compact rows still work without the startup cache.
    }
  },
});
