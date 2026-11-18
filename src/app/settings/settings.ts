import type { ModuleDefinition } from '~/modules/moduleDefinition';

export type SettingsModule = ModuleDefinition & {
  id: string;
};

export type SettingsEditorModule = Extract<SettingsModule, { control: 'EDITOR' }>;

export interface SettingsSubcategory {
  id: string;
  name: string;
  modules: SettingsModule[];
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
  showDescription: boolean;
}

interface SettingsLocation {
  category: SettingsCategory;
  subcategory: SettingsSubcategory | null;
}

export const Categorys = {
  Home: 1,
  Appearance: 2,
  Chat: 3,
  Video: 4,
  Layout: 5,
};

const SubcategoryOrder: Partial<Record<number, string[]>> = {
  [Categorys.Appearance]: ['Colors'],
  [Categorys.Chat]: [
    'Experience',
    'Appearance',
    'Cosmetics',
    'Input',
    'Emotes',
    'KICKs',
    'Highlights',
    'Moderation',
    'Performance',
  ],
  [Categorys.Video]: ['Player', 'Stream Quality', 'Audio', 'VODs', 'Clips', 'Raids'],
  [Categorys.Layout]: ['Chat', 'Channel', 'Nav', 'Autoclaim', 'Sidebar', 'Browse', 'Video Player'],
};

function getModulePlacement(module: SettingsModule): number {
  if (module.control !== 'EDITOR' || module.placement === 'inline') return 0;
  return module.placement === 'start' ? -1 : 1;
}

function arrangeSubcategoryModules(modules: SettingsModule[]): SettingsModule[] {
  return [...modules].sort((first, second) => getModulePlacement(first) - getModulePlacement(second));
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

export function getSettingsSearchResults(categories: SettingsCategory[], query: string): SettingsSearchResult[] {
  const terms = getSettingsSearchTerms(query);
  if (!terms.length) return [];
  const phrase = terms.join(' ');
  const matches = (text: string): boolean => terms.every((term) => text.includes(term));

  return categories
    .flatMap((category) =>
      category.subcategories.flatMap((subcategory) =>
        subcategory.modules.flatMap((module) => {
          const label = module.label.toLocaleLowerCase();
          const location = `${label} ${category.name} ${subcategory.name}`.toLocaleLowerCase();
          const showDescription = !matches(location);
          if (showDescription && !matches(`${location} ${module.description.toLocaleLowerCase()}`)) return [];

          let rank = 4;
          if (label === phrase) rank = 0;
          else if (label.startsWith(phrase)) rank = 1;
          else if (matches(label)) rank = 2;
          else if (!showDescription) rank = 3;

          return [
            {
              rank,
              result: {
                categoryId: category.id,
                categoryName: category.name,
                module,
                subcategoryId: subcategory.id,
                subcategoryName: subcategory.name,
                showDescription,
              },
            },
          ];
        }),
      ),
    )
    .sort((a, b) => a.rank - b.rank)
    .map(({ result }) => result);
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
  const categoryModules = Object.entries(modules).filter(([, module]) => module.category[0] === categoryId);

  for (const [moduleId, module] of categoryModules) {
    const name = module.category[1];
    const id = getSubcategoryId(name);
    const subcategory = subcategories.get(id) ?? { id, name, modules: [] };
    subcategory.modules.push({ id: moduleId, ...module });
    subcategories.set(id, subcategory);
  }

  for (const subcategory of subcategories.values()) {
    subcategory.modules = arrangeSubcategoryModules(subcategory.modules);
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

export function createSettingsCategories(modules: Record<string, ModuleDefinition>): SettingsCategory[] {
  return Object.entries(Categorys).map(([name, id]) => ({
    id,
    name,
    subcategories: createSubcategories(id, name, modules),
  }));
}

export function getDefaultSelection(categories: SettingsCategory[]): SettingsSelection {
  const category = categories[0];

  if (!category) throw new Error('Settings must include at least one category.');

  return { categoryId: category.id, subcategoryId: category.subcategories[0]?.id ?? null };
}

export function findSettingsLocation(categories: SettingsCategory[], selection: SettingsSelection): SettingsLocation {
  const category = categories.find((item) => item.id === selection.categoryId) ?? categories[0];

  if (!category) throw new Error('Settings must include at least one category.');

  const subcategory =
    category.subcategories.find((item) => item.id === selection.subcategoryId) ?? category.subcategories[0] ?? null;

  return { category, subcategory };
}
