import {
  CATEGORY_PRESETS,
  KEYWORD_RULES,
  KNOWN_PACKAGES,
  NATIVE_CATEGORY_MAP,
  type DrawerCategory,
} from '@/consts/appCategories';
import type { InstalledApp } from '@/data/installedAppsStore';
import { useTilesStore, type Drawer } from '@/data/tilesStore';

/**
 * Which preset drawer an app belongs in - all on-device, nothing sent anywhere:
 * 1. Canopy's hand-kept list of popular apps,
 * 2. the category the app declares to Android,
 * 3. words in its package name / label.
 * Null when none of those place it (it stays in the Drawer page only).
 */
export function categorize(app: InstalledApp): DrawerCategory | null {
  const known = KNOWN_PACKAGES[app.packageName];
  if (known) return known;
  if (app.category) {
    const mapped = NATIVE_CATEGORY_MAP[app.category];
    if (mapped) return mapped;
  }
  const haystack = `${app.packageName} ${app.label}`.toLowerCase();
  for (const [pattern, category] of KEYWORD_RULES) {
    if (pattern.test(haystack)) return category;
  }
  return null;
}

export interface CategorisePlan {
  byCategory: Record<DrawerCategory, InstalledApp[]>;
  unsorted: InstalledApp[];
}

/**
 * What auto-categorise would do. By default only apps not yet in a drawer are
 * placed; `includeSorted` re-sorts every app (moving them out of your drawers).
 */
export function planCategories(apps: InstalledApp[], drawers: Drawer[], includeSorted: boolean): CategorisePlan {
  const inDrawer = new Set(drawers.flatMap((drawer) => drawer.packageNames));
  const byCategory = Object.fromEntries(CATEGORY_PRESETS.map((preset) => [preset.id, [] as InstalledApp[]])) as Record<
    DrawerCategory,
    InstalledApp[]
  >;
  const unsorted: InstalledApp[] = [];

  for (const app of apps) {
    if (!includeSorted && inDrawer.has(app.packageName)) continue;
    const category = categorize(app);
    if (category) byCategory[category].push(app);
    else unsorted.push(app);
  }
  return { byCategory, unsorted };
}

/**
 * Creates any missing preset drawers (matched by name, so it reuses yours) and
 * fills them. Returns how many apps were placed.
 */
export function applyCategories(plan: CategorisePlan, only?: ReadonlySet<DrawerCategory>): number {
  let placed = 0;
  for (const preset of CATEGORY_PRESETS) {
    if (only && !only.has(preset.id)) continue;
    const apps = plan.byCategory[preset.id];
    if (apps.length === 0) continue;
    const store = useTilesStore.getState();
    const existing = store.drawers.find((drawer) => drawer.name.trim().toLowerCase() === preset.name.toLowerCase());
    const id = existing?.id ?? store.createDrawer(preset.name, preset.iconKey);
    const current = useTilesStore.getState().drawers.find((drawer) => drawer.id === id)?.packageNames ?? [];
    const additions = apps.map((app) => app.packageName).filter((pkg) => !current.includes(pkg));
    useTilesStore.getState().setDrawerApps(id, [...current, ...additions]);
    placed += additions.length;
  }
  return placed;
}
