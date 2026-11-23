import { useLayoutEffect, useRef, useState } from 'react';
import type { ChatEmote } from '~/types/emotes';
import { useEmoteMenu } from '~/app/chat/emote-menu/useEmoteMenu';
import { EmoteMenuHeader } from '~/app/chat/emote-menu/EmoteMenuHeader';
import { EmoteMenuTabs } from '~/app/chat/emote-menu/EmoteMenuTabs';
import { EmoteSet } from '~/app/chat/emote-menu/EmoteSet';

interface EmoteMenuProps {
  emotes: ChatEmote[];
  loading: boolean;
  onClose: () => void;
  onSelect: (emote: ChatEmote) => void;
}

const SET_HEADER_HEIGHT = 36;
const GRID_PADDING = 8;
const ROW_HEIGHT = 73;
const ROW_GAP = 4;
const ROW_STRIDE = ROW_HEIGHT + ROW_GAP;
const OVERSCAN_ROWS = 3;
const DEFAULT_VIEWPORT_HEIGHT = 340;

function getGridColumns(): number {
  return typeof window !== 'undefined' && window.innerWidth <= 390 ? 5 : 6;
}

export function EmoteMenu({ emotes, loading, onClose, onSelect }: EmoteMenuProps): React.JSX.Element {
  const { filter, query, collapsedSets, favorites, searchInput, sets, setFilter, setQuery, toggleSet, toggleFavorite } =
    useEmoteMenu(emotes);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [scrollRow, setScrollRow] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(DEFAULT_VIEWPORT_HEIGHT);
  const [columns, setColumns] = useState(getGridColumns);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    let frame = 0;

    const syncScroll = (): void => {
      frame = 0;
      const nextRow = Math.floor(body.scrollTop / ROW_STRIDE);
      setScrollRow((current) => (current === nextRow ? current : nextRow));
    };
    const scheduleScroll = (): void => {
      if (!frame) frame = window.requestAnimationFrame(syncScroll);
    };
    const syncSize = (): void => {
      const nextHeight = body.clientHeight || DEFAULT_VIEWPORT_HEIGHT;
      const nextColumns = getGridColumns();
      setViewportHeight((current) => (current === nextHeight ? current : nextHeight));
      setColumns((current) => (current === nextColumns ? current : nextColumns));
    };

    syncSize();
    body.addEventListener('scroll', scheduleScroll, { passive: true });
    window.addEventListener('resize', syncSize);
    const resizeObserver = new ResizeObserver(syncSize);
    resizeObserver.observe(body);
    return (): void => {
      window.cancelAnimationFrame(frame);
      body.removeEventListener('scroll', scheduleScroll);
      window.removeEventListener('resize', syncSize);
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

  const scrollTop = scrollRow * ROW_STRIDE;
  const overscanPx = OVERSCAN_ROWS * ROW_STRIDE;
  const visibleTop = scrollTop - overscanPx;
  const visibleBottom = scrollTop + viewportHeight + ROW_STRIDE + overscanPx;

  let offsetY = 0;
  const virtualSets = sets.map((set) => {
    const collapsed = collapsedSets.has(set.key);
    const totalRows = collapsed ? 0 : Math.ceil(set.emotes.length / columns);
    const gridHeight = totalRows > 0 ? GRID_PADDING * 2 + totalRows * ROW_HEIGHT + (totalRows - 1) * ROW_GAP : 0;
    const gridTop = offsetY + SET_HEADER_HEIGHT + GRID_PADDING;
    const startRow =
      totalRows > 0 ? Math.max(0, Math.min(totalRows, Math.floor((visibleTop - gridTop) / ROW_STRIDE))) : 0;
    const endRow =
      totalRows > 0 ? Math.max(startRow, Math.min(totalRows, Math.ceil((visibleBottom - gridTop) / ROW_STRIDE))) : 0;
    offsetY += SET_HEADER_HEIGHT + gridHeight;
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
              columns={columns}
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
