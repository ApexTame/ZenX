import type { CSSProperties } from 'react';
import { memo, startTransition, useEffect, useRef, useState } from 'react';
import { ModuleGroup } from '~/app/settings/components/ModuleGroup';
import type { SettingsEditorModule, SettingsSubcategory } from '~/app/settings/settings';
import { getSubcategoryAnchorId } from '~/app/settings/settings';
import type { ModuleDefinition } from '~/modules/moduleDefinition';

interface SubcategoryStyle extends CSSProperties {
  '--zenx-subcategory-height': string;
}

interface SettingsControlsProps {
  categoryId: number;
  categoryName: string;
  subcategories: SettingsSubcategory[];
  definitions: Record<string, ModuleDefinition>;
  moduleNoticeIds: Set<string>;
  active: boolean;
  needsAllSections: boolean;
  onVisibleSubcategoryChange: (categoryId: number, subcategoryId: string) => void;
  onModulesSeen: (moduleIds: string[]) => void;
  onEditorOpen: (module: SettingsEditorModule) => void;
}

const InitialVisibleSubcategories = 2;

const SettingsControls = memo(function SettingsControls({
  categoryId,
  categoryName,
  subcategories,
  definitions,
  moduleNoticeIds,
  active,
  needsAllSections,
  onVisibleSubcategoryChange,
  onModulesSeen,
  onEditorOpen,
}: SettingsControlsProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLSpanElement>(null);
  const [hydrated, setHydrated] = useState(
    () => needsAllSections || subcategories.length <= InitialVisibleSubcategories,
  );
  const allRendered = hydrated || needsAllSections;
  const renderedSubcategories = allRendered ? subcategories : subcategories.slice(0, InitialVisibleSubcategories);

  useEffect(() => {
    if (!active || hydrated) return;
    // Mount remaining off-screen subcategories after the first viewport paints so initial category clicks stay fast.
    const frame = window.requestAnimationFrame(() => {
      startTransition(() => setHydrated(true));
    });
    return (): void => window.cancelAnimationFrame(frame);
  }, [active, hydrated]);

  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    const scroller = container?.closest<HTMLElement>('.zenx-options-content');
    if (!container || !scroller) return;

    const orderedIds: string[] = [];
    const elementToId = new Map<Element, string>();
    for (const subcategory of renderedSubcategories) {
      const element = container.querySelector<HTMLElement>(
        `#${CSS.escape(getSubcategoryAnchorId(categoryId, subcategory.id))}`,
      );
      if (!element) continue;
      orderedIds.push(subcategory.id);
      elementToId.set(element, subcategory.id);
    }
    if (!orderedIds.length) return;

    const intersecting = new Set<string>();
    let atBottom = false;
    let lastVisibleId: string | undefined;

    const reportActive = (id: string): void => {
      if (id === lastVisibleId) return;
      lastVisibleId = id;
      onVisibleSubcategoryChange(categoryId, id);
    };

    const pickActive = (): void => {
      if (atBottom && orderedIds.length > 1 && scroller.scrollTop > 2) {
        const lastId = orderedIds[orderedIds.length - 1];
        if (lastId) reportActive(lastId);
        return;
      }
      for (const id of orderedIds) {
        if (!intersecting.has(id)) continue;
        reportActive(id);
        return;
      }
    };

    // Pure IntersectionObserver tracking (zero scroll listeners, ResizeObservers, or layout reads).
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = elementToId.get(entry.target);
          if (!id) continue;
          if (entry.isIntersecting) intersecting.add(id);
          else intersecting.delete(id);
        }
        pickActive();
      },
      { root: scroller, rootMargin: '-8% 0px -65% 0px', threshold: 0 },
    );

    elementToId.forEach((_, element) => observer.observe(element));

    // Observe a zero-layout-space bottom sentinel so short trailing subcategories still highlight at max scroll.
    const bottomSentinel = allRendered && orderedIds.length > 1 ? bottomRef.current : null;
    const bottomObserver = bottomSentinel
      ? new IntersectionObserver(
          (entries) => {
            atBottom = entries.some((entry) => entry.isIntersecting);
            pickActive();
          },
          { root: scroller, rootMargin: '0px 0px -12px 0px', threshold: 0 },
        )
      : null;

    if (bottomSentinel && bottomObserver) bottomObserver.observe(bottomSentinel);

    return (): void => {
      observer.disconnect();
      bottomObserver?.disconnect();
    };
  }, [active, allRendered, categoryId, onVisibleSubcategoryChange, renderedSubcategories]);

  useEffect(() => {
    if (!active || !moduleNoticeIds.size) return;
    const container = containerRef.current;
    const scroller = container?.closest<HTMLElement>('.zenx-options-content');
    if (!container || !scroller) return;

    const unreadByElement = new Map<Element, string[]>();
    for (const subcategory of renderedSubcategories) {
      const unreadIds = subcategory.modules
        .filter((module) => moduleNoticeIds.has(module.id))
        .map((module) => module.id);
      if (!unreadIds.length) continue;
      const element = container.querySelector<HTMLElement>(
        `#${CSS.escape(getSubcategoryAnchorId(categoryId, subcategory.id))}`,
      );
      if (element) unreadByElement.set(element, unreadIds);
    }
    if (!unreadByElement.size) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const seenIds: string[] = [];
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const ids = unreadByElement.get(entry.target);
          if (!ids) continue;
          seenIds.push(...ids);
          unreadByElement.delete(entry.target);
          observer.unobserve(entry.target);
        }
        if (seenIds.length) onModulesSeen(seenIds);
      },
      { root: scroller, threshold: 0.15 },
    );

    unreadByElement.forEach((_, element) => observer.observe(element));
    return (): void => observer.disconnect();
  }, [active, categoryId, moduleNoticeIds, onModulesSeen, renderedSubcategories]);

  return (
    <div ref={containerRef} className="zenx-options-tabs">
      {renderedSubcategories.map((subcategory) => {
        const subcategoryStyle: SubcategoryStyle = {
          '--zenx-subcategory-height': `${24 + subcategory.groups.length * 66}px`,
        };
        return (
          <div id={getSubcategoryAnchorId(categoryId, subcategory.id)} style={subcategoryStyle} key={subcategory.id}>
            {subcategory.name !== categoryName && <h3>{subcategory.name}</h3>}
            <div>
              {subcategory.groups.map((group) => (
                <ModuleGroup
                  key={group.module.id}
                  group={group}
                  definitions={definitions}
                  moduleNoticeIds={moduleNoticeIds}
                  onEditorOpen={onEditorOpen}
                />
              ))}
            </div>
          </div>
        );
      })}
      {allRendered && subcategories.length > 1 && <span ref={bottomRef} aria-hidden="true" />}
    </div>
  );
});

export default SettingsControls;
