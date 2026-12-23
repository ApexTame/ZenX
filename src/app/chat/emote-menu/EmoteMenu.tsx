import { useLayoutEffect, useRef, useState } from 'react';
import type { ChatEmote } from '~/types/emotes';
import { useEmoteMenu } from '~/app/chat/emote-menu/useEmoteMenu';
import { EmoteMenuHeader } from '~/app/chat/emote-menu/EmoteMenuHeader';
import { EmoteMenuTabs } from '~/app/chat/emote-menu/EmoteMenuTabs';
import { EmoteSet } from '~/app/chat/emote-menu/EmoteSet';
import {
  GridColumns,
  GridPadding,
  RowGap,
  RowHeight,
  RowStride,
  SetHeaderHeight,
} from '~/app/chat/emote-menu/emoteGrid';

interface EmoteMenuProps {
  emotes: ChatEmote[];
  loading: boolean;
  onClose: () => void;
  onSelect: (emote: ChatEmote) => void;
}

const OVERSCAN_ROWS = 3;
const DEFAULT_VIEWPORT_HEIGHT = 340;

export function EmoteMenu({ emotes, loading, onClose, onSelect }: EmoteMenuProps): React.JSX.Element {
  const { filter, query, collapsedSets, favorites, searchInput, sets, setFilter, setQuery, toggleSet, toggleFavorite } =
    useEmoteMenu(emotes);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [scrollRow, setScrollRow] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(DEFAULT_VIEWPORT_HEIGHT);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    let frame = 0;

    const syncScroll = (): void => {
      frame = 0;
      const nextRow = Math.floor(body.scrollTop / RowStride);
      setScrollRow((current) => (current === nextRow ? current : nextRow));
    };
    const scheduleScroll = (): void => {
      if (!frame) frame = window.requestAnimationFrame(syncScroll);
    };
    const syncSize = (): void => {
      const nextHeight = body.clientHeight || DEFAULT_VIEWPORT_HEIGHT;
      setViewportHeight((current) => (current === nextHeight ? current : nextHeight));
    };

    syncSize();
    body.addEventListener('scroll', scheduleScroll, { passive: true });
    const resizeObserver = new ResizeObserver(syncSize);
    resizeObserver.observe(body);
    return (): void => {
      window.cancelAnimationFrame(frame);
      body.removeEventListener('scroll', scheduleScroll);
      resizeObserver.disconnect();
    };
  }, []);

  const resetScroll = (): void => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    setScrollRow(0);
  };

  const handleQueryChange = (nextQuery: string): void => {
    resetScroll();
    setQuery(nextQuery);
  };

  const handleFilterChange = (nextFilter: typeof filter): void => {
    resetScroll();
    setFilter(nextFilter);
  };

  const scrollTop = scrollRow * RowStride;
  const overscanPx = OVERSCAN_ROWS * RowStride;
  const visibleTop = scrollTop - overscanPx;
  const visibleBottom = scrollTop + viewportHeight + RowStride + overscanPx;

  let offsetY = 0;
  const virtualSets = sets.map((set) => {
    const collapsed = collapsedSets.has(set.key);
    const totalRows = collapsed ? 0 : Math.ceil(set.emotes.length / GridColumns);
    const gridHeight = totalRows > 0 ? GridPadding * 2 + totalRows * RowHeight + (totalRows - 1) * RowGap : 0;
    const gridTop = offsetY + SetHeaderHeight + GridPadding;
    const startRow =
      totalRows > 0 ? Math.max(0, Math.min(totalRows, Math.floor((visibleTop - gridTop) / RowStride))) : 0;
    const endRow =
      totalRows > 0 ? Math.max(startRow, Math.min(totalRows, Math.ceil((visibleBottom - gridTop) / RowStride))) : 0;
    offsetY += SetHeaderHeight + gridHeight;
    return { set, collapsed, totalRows, gridHeight, startRow, endRow };
  });

  return (
    <div className="zenx-emote-menu" aria-label="ZenX emote menu">
      <EmoteMenuHeader query={query} searchInput={searchInput} onQueryChange={handleQueryChange} onClose={onClose} />
      <EmoteMenuTabs selected={filter} onSelect={handleFilterChange} />
      <div ref={bodyRef} className="zenx-emote-menu-body">
        {loading && <div className="zenx-emote-menu-empty">Loading emotes…</div>}
        {!loading && !sets.length && <div className="zenx-emote-menu-empty">No emotes found.</div>}
        {!loading &&
          virtualSets.map(({ set, collapsed, totalRows, gridHeight, startRow, endRow }) => (
            <EmoteSet
              key={set.key}
              set={set}
              collapsed={collapsed}
              totalRows={totalRows}
              gridHeight={gridHeight}
              startRow={startRow}
              endRow={endRow}
              favorites={favorites}
              onSelect={onSelect}
              onToggleFavorite={toggleFavorite}
              onToggle={toggleSet}
            />
          ))}
      </div>
    </div>
  );
}
