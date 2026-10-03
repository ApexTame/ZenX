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
    const update = (): void => {
      const atEnd =
        scroller.scrollHeight > scroller.clientHeight &&
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
      const positions = targets.map(({ id, element }) => ({ id, top: element.getBoundingClientRect().top }));
      const activationLine = getSubcategoryActivationLine(
        scroller.getBoundingClientRect().top,
        scroller.clientHeight,
        scroller.scrollTop,
      );
      const visibleId = getVisibleSubcategoryId(positions, activationLine, atEnd);
      if (visibleId) onVisibleChange(categoryId, visibleId);
    };
    update();
    scroller.addEventListener('scroll', update, { passive: true });
    return (): void => scroller.removeEventListener('scroll', update);
  }, [categoryId, onVisibleChange, subcategories]);

  return contentRef;
}
