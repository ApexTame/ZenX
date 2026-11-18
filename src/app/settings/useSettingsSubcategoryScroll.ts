import { useEffect, useRef } from 'react';
import type { SettingsSubcategory } from '~/app/settings/settings';
import { getSubcategoryAnchorId } from '~/app/settings/settings';

interface SubcategoryPosition {
  id: string;
  top: number;
}

function getVisibleSubcategoryId(positions: SubcategoryPosition[], activationLine: number, atEnd: boolean) {
  if (atEnd) return positions.at(-1)?.id;

  let visibleId = positions[0]?.id;
  for (const position of positions) {
    if (position.top > activationLine) break;
    visibleId = position.id;
  }
  return visibleId;
}

export function useSettingsSubcategoryScroll(
  categoryId: number,
  subcategories: SettingsSubcategory[],
  onVisibleChange: (categoryId: number, subcategoryId: string) => void,
) {
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const content = contentRef.current;
    const scroller = content?.closest<HTMLElement>('.zenx-settings-content');
    if (!content || !scroller) return;
    const targets = subcategories.flatMap((subcategory) => {
      const element = content.querySelector<HTMLElement>(
        `#${CSS.escape(getSubcategoryAnchorId(categoryId, subcategory.id))}`,
      );
      return element ? [{ id: subcategory.id, element }] : [];
    });
    let positions: SubcategoryPosition[] = [];
    let height = 0;
    let maximumScroll = 0;
    const update = (): void => {
      const scrollTop = scroller.scrollTop;
      const atEnd = maximumScroll > 0 && scrollTop >= maximumScroll - 1;
      const activationOffset = scrollTop <= 1 ? 34 : Math.max(34, height * 0.4);
      const activationLine = scrollTop + activationOffset;
      const visibleId = getVisibleSubcategoryId(positions, activationLine, atEnd);
      if (visibleId) onVisibleChange(categoryId, visibleId);
    };
    const measure = (): void => {
      height = scroller.clientHeight;
      maximumScroll = scroller.scrollHeight - height;
      // The scroller and subcategories share the menu as their offset parent.
      // Layout offsets stay stable while dragging or animating the menu.
      const origin = scroller.offsetTop;
      positions = targets.map(({ id, element }) => ({ id, top: element.offsetTop - origin }));
      update();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    observer.observe(content);
    targets.forEach(({ element }) => observer.observe(element));
    scroller.addEventListener('scroll', update, { passive: true });
    return (): void => {
      observer.disconnect();
      scroller.removeEventListener('scroll', update);
    };
  }, [categoryId, onVisibleChange, subcategories]);

  return contentRef;
}
