import { useEffect } from 'react';
import type { RefObject } from 'react';
import { attachCustomScrollbar } from '~/common/customScrollbar';

export function useCustomScrollbar(
  scroller: RefObject<HTMLElement | null>,
  scrollbar: RefObject<HTMLElement | null>,
  thumb: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!scroller.current || !scrollbar.current || !thumb.current) return;
    return attachCustomScrollbar(scroller.current, scrollbar.current, thumb.current).destroy;
  }, [scroller, scrollbar, thumb]);
}
