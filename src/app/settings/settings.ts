import type { ModuleDefinition } from '~/modules/moduleDefinition';

export type SettingsModule = ModuleDefinition & {
  id: string;
};

export type SettingsEditorModule = Extract<SettingsModule, { control: 'EDITOR' }>;

export interface SettingsModuleGroup {
  module: SettingsModule;
  children: SettingsModuleGroup[];
}

export interface SettingsSubcategory {
  id: string;
  name: string;
  modules: SettingsModule[];
  groups: SettingsModuleGroup[];
}

export interface SettingsCategory {
  id: number;
  name: string;
  subcategories: SettingsSubcategory[];
}

export interface SettingsSelection {
  categoryId: number;
  subcategoryId: string | null;
}

export interface SettingsSearchResult {
  categoryId: number;
  categoryName: string;
  module: SettingsModule;
  subcategoryId: string;
  subcategoryName: string;
  parentIds: string[];
  parentLabels: string[];
  showDescription: boolean;
}

interface SettingsLocation {
  category: SettingsCategory;
  subcategory: SettingsSubcategory | null;
}

interface IndexedSearchEntry {
  categoryId: number;
  categoryName: string;
  subcategoryId: string;
  subcategoryName: string;
  parentIds: string[];
  parentLabels: string[];
  module: SettingsModule;
  label: string;
  location: string;
  fullText: string;
}

export interface SettingsIndex {
  categories: SettingsCategory[];
  categoryById: Map<number, SettingsCategory>;
  subcategoriesByCategory: Map<number, Map<string, SettingsSubcategory>>;
  parentIdsByModule: Map<string, string[]>;
  searchEntries: IndexedSearchEntry[];
}

export const Categories = {
  Home: 1,
  Appearance: 2,
  Chat: 3,
  Video: 4,
  Layout: 5,
} as const;

const SubcategoryOrder: Partial<Record<number, string[]>> = {
  [Categories.Appearance]: ['Colors', 'Chat Style', 'Cosmetics'],
  [Categories.Chat]: ['General', 'URL Previews', 'Input', 'Emotes', 'Highlights', 'Moderation', 'Performance'],
  [Categories.Video]: ['Player', 'Controls', 'Stream Quality', 'Audio', 'AdBlocker', 'VODs & Clips'],
  [Categories.Layout]: ['Sidebar', 'Browse', 'Channel', 'Chat', 'Navigation', 'Custom', 'Autoclaim'],
};

const ControlTypeRank: Record<SettingsModule['control'], number> = {
  TOGGLE: 0,
  SELECT: 1,
  SLIDER: 2,
  TEXT: 3,
  COLOR: 4,
  EDITOR: 5,
};

const ModuleOrder = new Map<string, number>(
  [
    // Appearance > Colors
    'zenx-accent-color',
    'ui-transparency',
    'kick-accent-color',
    'kick-background-color',
    'kick-sub-ui-color',
    // Appearance > Chat Style
    'message-style',
    'timestamp-format',
    'alternate-backgrounds',
    'badge-display',
    'custom-chat-font-size',
    // Appearance > Cosmetics
    'seven-tv-badges',
    'username-paints',
    'kicks-appearance',
    // Chat > General
    'chat-left-side',
    'vod-chat-resize',
    'fullscreen-chat',
    'chat-search',
    'auto-messages',
    'blocked-content',
    // Chat > URL Previews
    'clip-previews',
    'twitch-clip-previews',
    'youtube-url-previews',
    // Chat > Input
    'allow-duplicate-messages',
    'quick-send-message',
    'sent-message-history',
    'quick-copy',
    // Chat > Emotes
    'emote-suggestions',
    'favorite-quick-emotes',
    'emote-tooltips',
    'emote-button-placement',
    'typed-emote-images',
    'emote-size',
    'emote-spacing',
    // Chat > Highlights
    'highlight-replies',
    'highlight-yourself',
    'mention-alerts',
    'highlight-style',
    'highlight-messages',
    'highlight-users',
    // Chat > Moderation
    'inline-moderation',
    'drag-to-moderate',
    'moderation-events',
    'ignore-clear-chat',
    'mod-logger',
    'nuke-command',
    'default-timeout',
    'keyword-moderation-rules',
    'moderated-channels',
    // Chat > Performance
    'chat-catch-up',
    'new-message-delay',
    'chat-history-size',
    // Video > Player
    'refresh-stream',
    'auto-restart-player',
    'adaptive-speed',
    'stream-stats',
    'auto-theatre-mode',
    'skip-mature-warning',
    'auto-leave-raids',
    'latency',
    'screenshot-button',
    // Video > Controls
    'volume-on-mouse-wheel',
    'action-on-click',
    // Video > Stream Quality
    'auto-max-quality',
    'remember-stream-quality',
    // Video > Audio
    'remember-volume',
    'audio-compressor',
    // Video > AdBlocker
    'ad-blocker',
    'ad-blocker-live',
    'ad-blocker-vod',
    'ad-blocker-end-stream',
    'ad-blocker-banners',
    'ad-blocker-notice',
    'ad-blocker-whitelist',
    'ad-blocker-stats',
    // Video > VODs & Clips
    'vod-resume',
    'vod-bookmarks',
    'vod-chat-heatmap',
    'vod-sections',
    'vod-hold-to-speed',
    'local-time',
    'vod-downloader',
    'clean-clips',
    'custom-seek-times',
    // Layout > Sidebar
    'compact-sidebar',
    'auto-expand-following',
    'sidebar-following-tools',
    'sidebar-online-offline',
    'sidebar-viewer-sort',
    'show-hidden-viewer-count',
    'sidebar-last-live',
    'sidebar-favorites',
    'sidebar-stream-preview',
    'disable-native-sidebar-previews',
    'hide-left-sidebar',
    'hide-recommended-channels',
    // Layout > Browse
    'stream-card-uptime',
    'hide-featured-stream',
    'hide-top-categories',
    'hide-floating-player',
    // Layout > Channel
    'hide-follow-button',
    'hide-channel-notifications',
    'hide-subscribe-button',
    'hide-gift-subs-button',
    // Layout > Chat
    'hide-chat-panel',
    'hide-chat-input',
    'hide-chat-Button',
    'hide-channel-points',
    'hide-gift-shop',
    'hide-pinned-kicks',
    // Layout > Navigation
    'hide-search-bar',
    'hide-kicks-button',
    // Layout > Custom
    'custom-hide-elements',
    'custom-hide-elements-editor',
    // Layout > Autoclaim
    'auto-claim-daily-rewards',
    'auto-claim-drops',
    'auto-claim-drops-editor',
  ].map((id, index) => [id, index]),
);

function getModulePlacement(module: SettingsModule): number {
  if (module.control !== 'EDITOR' || module.placement === 'inline') return 0;
  return module.placement === 'start' ? -1 : 1;
}

function compareRootModules(first: SettingsModule, second: SettingsModule): number {
  const placementDiff = getModulePlacement(first) - getModulePlacement(second);
  if (placementDiff !== 0) return placementDiff;

  const firstOrder = ModuleOrder.get(first.id);
  const secondOrder = ModuleOrder.get(second.id);
  if (firstOrder !== undefined || secondOrder !== undefined) {
    return (firstOrder ?? Number.MAX_SAFE_INTEGER) - (secondOrder ?? Number.MAX_SAFE_INTEGER);
  }

  const controlDiff = ControlTypeRank[first.control] - ControlTypeRank[second.control];
  if (controlDiff !== 0) return controlDiff;
  return first.label.localeCompare(second.label);
}

export function isSettingsGroupEnabled(parent: ModuleDefinition, storedValue: unknown): boolean {
  if (parent.control === 'SELECT') {
    return (typeof storedValue === 'string' ? storedValue : parent.defaultValue) !== 'disabled';
  }
  return typeof storedValue === 'boolean' ? storedValue : Boolean(parent.defaultValue);
}

function isCollapsibleParent(parent: SettingsModule, condition: SettingsModule['disabledIf']): boolean {
  if (!condition) return false;
  if (parent.control === 'TOGGLE') return condition.equals === false;
  if (parent.control === 'SELECT') return condition.equals === 'disabled';
  return false;
}

function getParentModuleId(module: SettingsModule, byId: Map<string, SettingsModule>): string | null {
  const condition = module.disabledIf;
  if (!condition || condition.setting === module.id) return null;

  const parent = byId.get(condition.setting);
  if (!parent || !isCollapsibleParent(parent, condition)) return null;

  // Guard against accidental cycles in parent chains.
  const visited = new Set<string>([module.id]);
  let current: SettingsModule | undefined = parent;
  while (current) {
    if (visited.has(current.id)) return null;
    visited.add(current.id);
    const nextCondition = current.disabledIf;
    if (!nextCondition) break;
    const nextParent = byId.get(nextCondition.setting);
    if (!nextParent || !isCollapsibleParent(nextParent, nextCondition)) break;
    current = nextParent;
  }

  return parent.id;
}

function flattenModuleGroups(groups: SettingsModuleGroup[]): SettingsModule[] {
  const result: SettingsModule[] = [];
  const visit = (items: SettingsModuleGroup[]): void => {
    for (const item of items) {
      result.push(item.module);
      if (item.children.length) visit(item.children);
    }
  };
  visit(groups);
  return result;
}

function buildSubcategoryGroups(modules: SettingsModule[]): SettingsModuleGroup[] {
  const byId = new Map<string, SettingsModule>();
  const nodes = new Map<string, SettingsModuleGroup>();
  for (const module of modules) {
    byId.set(module.id, module);
    nodes.set(module.id, { module, children: [] });
  }

  const roots: SettingsModuleGroup[] = [];
  for (const module of modules) {
    const node = nodes.get(module.id)!;
    const parentId = getParentModuleId(module, byId);
    const parentNode = parentId ? nodes.get(parentId) : undefined;
    if (parentNode) parentNode.children.push(node);
    else roots.push(node);
  }

  return roots.sort((first, second) => compareRootModules(first.module, second.module));
}

export function getSubcategoryAnchorId(categoryId: number, subcategoryId: string): string {
  return `zenx-settings-${categoryId}-${subcategoryId}`;
}

export function getModuleAnchorId(moduleId: string): string {
  return `zenx-settings-module-${moduleId}`;
}

export function getSettingsSearchTerms(query: string): string[] {
  return query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
}

function getSubcategoryId(name: string): string {
  return name
    .trim()
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');
}

function createSubcategories(
  categoryId: number,
  categoryName: string,
  modules: Record<string, ModuleDefinition>,
): SettingsSubcategory[] {
  const subcategories = new Map<string, SettingsSubcategory>();

  for (const [moduleId, module] of Object.entries(modules)) {
    if (module.category[0] !== categoryName) continue;
    const name = module.category[1];
    const id = getSubcategoryId(name);
    const subcategory = subcategories.get(id) ?? { id, name, modules: [], groups: [] };
    subcategory.modules.push({ id: moduleId, ...module });
    subcategories.set(id, subcategory);
  }

  for (const subcategory of subcategories.values()) {
    subcategory.groups = buildSubcategoryGroups(subcategory.modules);
    subcategory.modules = flattenModuleGroups(subcategory.groups);
  }

  const primaryId = getSubcategoryId(categoryName);
  const order = SubcategoryOrder[categoryId] ?? [];
  return [...subcategories.values()].sort((first, second) => {
    const firstIsPrimary = first.id === primaryId;
    const secondIsPrimary = second.id === primaryId;

    if (firstIsPrimary !== secondIsPrimary) return firstIsPrimary ? -1 : 1;

    const firstIndex = order.indexOf(first.name);
    const secondIndex = order.indexOf(second.name);
    const firstOrder = firstIndex === -1 ? order.length : firstIndex;
    const secondOrder = secondIndex === -1 ? order.length : secondIndex;

    if (firstOrder !== secondOrder) return firstOrder - secondOrder;
    return first.name.localeCompare(second.name);
  });
}

export function createSettingsIndex(modules: Record<string, ModuleDefinition>): SettingsIndex {
  const categories = Object.entries(Categories).map(([name, id]) => ({
    id,
    name,
    subcategories: createSubcategories(id, name, modules),
  }));
  const categoryById = new Map<number, SettingsCategory>();
  const subcategoriesByCategory = new Map<number, Map<string, SettingsSubcategory>>();
  const parentIdsByModule = new Map<string, string[]>();
  const searchEntries: IndexedSearchEntry[] = [];

  for (const category of categories) {
    categoryById.set(category.id, category);
    const subcategoryMap = new Map<string, SettingsSubcategory>();
    subcategoriesByCategory.set(category.id, subcategoryMap);

    for (const subcategory of category.subcategories) {
      subcategoryMap.set(subcategory.id, subcategory);
      const indexGroup = (group: SettingsModuleGroup, parentIds: string[], parentLabels: string[]): void => {
        const { module } = group;
        if (parentIds.length) parentIdsByModule.set(module.id, parentIds);
        const label = module.label.toLocaleLowerCase();
        const location =
          `${label} ${category.name} ${subcategory.name}${parentLabels.length ? ` ${parentLabels.join(' ')}` : ''}`.toLocaleLowerCase();
        searchEntries.push({
          categoryId: category.id,
          categoryName: category.name,
          subcategoryId: subcategory.id,
          subcategoryName: subcategory.name,
          parentIds,
          parentLabels,
          module,
          label,
          location,
          fullText: `${location} ${module.description.toLocaleLowerCase()}`,
        });

        if (!group.children.length) return;
        const nextParentIds = [...parentIds, module.id];
        const nextParentLabels = [...parentLabels, module.label];
        for (const child of group.children) indexGroup(child, nextParentIds, nextParentLabels);
      };

      for (const group of subcategory.groups) indexGroup(group, [], []);
    }
  }

  return { categories, categoryById, subcategoriesByCategory, parentIdsByModule, searchEntries };
}

export function getDefaultSelection(index: SettingsIndex): SettingsSelection {
  const category = index.categories[0];

  if (!category) throw new Error('Settings must include at least one category.');

  return { categoryId: category.id, subcategoryId: category.subcategories[0]?.id ?? null };
}

export function resolveSettingsLocation(index: SettingsIndex, selection: SettingsSelection): SettingsLocation {
  const category = index.categoryById.get(selection.categoryId) ?? index.categories[0];

  if (!category) throw new Error('Settings must include at least one category.');

  const subcategory =
    (selection.subcategoryId ? index.subcategoriesByCategory.get(category.id)?.get(selection.subcategoryId) : null) ??
    category.subcategories[0] ??
    null;

  return { category, subcategory };
}

export function searchSettings(index: SettingsIndex, query: string): SettingsSearchResult[] {
  const terms = getSettingsSearchTerms(query);
  if (!terms.length) return [];
  const phrase = terms.join(' ');
  const matches = (text: string): boolean => terms.every((term) => text.includes(term));

  const ranked: Array<{ rank: number; result: SettingsSearchResult }> = [];
  for (const entry of index.searchEntries) {
    const showDescription = !matches(entry.location);
    if (showDescription && !matches(entry.fullText)) continue;

    let rank = 4;
    if (entry.label === phrase) rank = 0;
    else if (entry.label.startsWith(phrase)) rank = 1;
    else if (matches(entry.label)) rank = 2;
    else if (!showDescription) rank = 3;

    ranked.push({
      rank,
      result: {
        categoryId: entry.categoryId,
        categoryName: entry.categoryName,
        module: entry.module,
        subcategoryId: entry.subcategoryId,
        subcategoryName: entry.subcategoryName,
        parentIds: entry.parentIds,
        parentLabels: entry.parentLabels,
        showDescription,
      },
    });
  }

  return ranked.sort((first, second) => first.rank - second.rank).map(({ result }) => result);
}
