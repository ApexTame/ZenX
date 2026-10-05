import { useEffect, useRef } from 'react';
import type { SettingsSubcategory } from '~/app/settings/settings';
import { getSubcategoryActivationLine, getSubcategoryAnchorId, getVisibleSubcategoryId } from '~/app/settings/settings';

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
    let positions: { id: string; top: number }[] = [];
    let height = 0;
    let maximumScroll = 0;
    const update = (): void => {
      const scrollTop = scroller.scrollTop;
      const atEnd = maximumScroll > 0 && scrollTop >= maximumScroll - 1;
      const activationLine = scrollTop + getSubcategoryActivationLine(0, height, scrollTop);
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
