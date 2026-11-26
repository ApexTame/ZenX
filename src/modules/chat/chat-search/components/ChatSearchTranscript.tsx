import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent, UIEvent } from 'react';
import CaptionsIcon from '~/assets/Icons/ModuleIcons/CaptionsIcon';
import { ChatSearchTranscriptControls } from '~/modules/chat/chat-search/components/ChatSearchTranscriptControls';
import { ChatSearchTranscriptList } from '~/modules/chat/chat-search/components/ChatSearchTranscriptList';
import { formatSearchTime } from '~/modules/chat/chat-search/core/searchTime';
import type { TranscriptMatch } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type { SearchPanelState } from '~/modules/chat/chat-search/hooks/useSearchPanel';
import type { VodTranscriptState } from '~/modules/chat/chat-search/hooks/useVodTranscript';

interface ChatSearchTranscriptProps {
  isVod: boolean;
  video: HTMLVideoElement | null;
  transcript: VodTranscriptState;
  onSeek: SearchPanelState['seek'];
  onCopy: SearchPanelState['copy'];
}

const InitialVisibleCount = 120;
const VisiblePageSize = 120;

function findPlayingRowIndex(matches: TranscriptMatch[], playbackTime: number | null): number {
  if (playbackTime === null || !matches.length) return -1;

  let bestIndex = -1;
  let bestDistance = Infinity;

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i]!;
    if (playbackTime >= match.time && playbackTime <= match.end + 3) return i;
    const distance = playbackTime - match.time;
    if (distance >= 0 && distance <= 12 && distance < bestDistance) {
      bestDistance = distance;
      bestIndex = i;
    }
  }

  return bestIndex;
}

function findClosestMatchIndex(matches: TranscriptMatch[], targetTime: number): number {
  if (!matches.length) return -1;

  let bestIndex = 0;
  let bestDistance = Infinity;

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i]!;
    if (targetTime >= match.time && targetTime <= match.end + 2) return i;
    const distance = Math.abs(match.time - targetTime);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = i;
    }
  }

  return bestIndex;
}

export function ChatSearchTranscript({
  isVod,
  video,
  transcript,
  onSeek,
  onCopy,
}: ChatSearchTranscriptProps): React.JSX.Element {
  const viewKey = `${transcript.query}\0${transcript.newestFirst ? 1 : 0}\0${transcript.selectedTrackId}`;
  const [viewState, setViewState] = useState({ key: viewKey, selected: 0, visible: InitialVisibleCount });
  const [playbackTime, setPlaybackTime] = useState<number | null>(() =>
    video && Number.isFinite(video.currentTime) ? Math.floor(video.currentTime) : null,
  );
  const listRef = useRef<HTMLDivElement>(null);
  const scrollTargetRef = useRef<{ index: number; block: ScrollLogicalPosition } | null>(null);

  const selectedIndex = viewState.key === viewKey ? viewState.selected : 0;
  const visibleCount = viewState.key === viewKey ? viewState.visible : InitialVisibleCount;

  useEffect(() => {
    if (!isVod || !video) return;
    const sync = (): void => {
      if (!Number.isFinite(video.currentTime)) return;
      const next = Math.floor(video.currentTime);
      setPlaybackTime((current) => (current === next ? current : next));
    };
    video.addEventListener('timeupdate', sync);
    video.addEventListener('seeked', sync);
    return (): void => {
      video.removeEventListener('timeupdate', sync);
      video.removeEventListener('seeked', sync);
    };
  }, [isVod, video]);

  const visibleMatches = useMemo(() => transcript.matches.slice(0, visibleCount), [transcript.matches, visibleCount]);
  const activeIndex = visibleMatches.length ? Math.min(selectedIndex, visibleMatches.length - 1) : -1;
  const playingIndex = useMemo(
    () => (transcript.matchMode === 'browse' ? findPlayingRowIndex(visibleMatches, playbackTime) : -1),
    [playbackTime, transcript.matchMode, visibleMatches],
  );

  useEffect(() => {
    const pending = scrollTargetRef.current;
    const targetIndex = pending ? pending.index : activeIndex;
    const block = pending ? pending.block : 'nearest';
    scrollTargetRef.current = null;
    if (targetIndex < 0) return;

    const item = listRef.current?.querySelector<HTMLElement>(`[data-index="${targetIndex}"]`);
    item?.scrollIntoView({ block });
  }, [activeIndex, visibleCount]);

  const setSelectedIndex = (next: number): void => {
    setViewState((current) => ({
      key: viewKey,
      selected: next,
      visible: current.key === viewKey ? current.visible : InitialVisibleCount,
    }));
  };

  const jumpToCurrent = (): void => {
    if (!video || !Number.isFinite(video.currentTime) || !transcript.matches.length) return;
    const targetIndex = findClosestMatchIndex(transcript.matches, video.currentTime);
    if (targetIndex < 0) return;

    scrollTargetRef.current = { index: targetIndex, block: 'center' };
    setViewState((current) => {
      const currentVisible = current.key === viewKey ? current.visible : InitialVisibleCount;
      return { key: viewKey, selected: targetIndex, visible: Math.max(currentVisible, targetIndex + 24) };
    });
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (!visibleMatches.length) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = Math.min(transcript.matches.length - 1, activeIndex + 1);
      setViewState((current) => {
        const currentVisible = current.key === viewKey ? current.visible : InitialVisibleCount;
        return {
          key: viewKey,
          selected: next,
          visible: next >= currentVisible ? currentVisible + VisiblePageSize : currentVisible,
        };
      });
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelectedIndex(Math.max(0, activeIndex - 1));
      return;
    }

    if (event.key === 'Enter' && activeIndex >= 0) {
      const target = visibleMatches[activeIndex];
      if (!target) return;
      event.preventDefault();
      onSeek(Math.floor(target.time));
    }
  };

  const handleListScroll = (event: UIEvent<HTMLDivElement>): void => {
    if (visibleCount >= transcript.matches.length) return;
    const node = event.currentTarget;
    if (node.scrollTop + node.clientHeight >= node.scrollHeight - 240) {
      setViewState((current) => {
        const currentVisible = current.key === viewKey ? current.visible : InitialVisibleCount;
        const currentSelected = current.key === viewKey ? current.selected : 0;
        return {
          key: viewKey,
          selected: currentSelected,
          visible: Math.min(transcript.matches.length, currentVisible + VisiblePageSize),
        };
      });
    }
  };

  const copyMatch = (event: MouseEvent<HTMLElement>, match: TranscriptMatch): void => {
    event.preventDefault();
    event.stopPropagation();
    onCopy(`[${formatSearchTime(match.time)}] ${match.snippet}`, event.clientX, event.clientY);
  };

  if (!isVod) {
    return (
      <div className="zenx-search-timeline">
        <div className="zenx-search-empty">
          <span className="empty-icon" aria-hidden="true">
            <CaptionsIcon />
          </span>
          <span className="empty-title">VOD transcript search</span>
          <span className="empty-description">
            Open a Kick VOD to search spoken words and jump straight to the exact moment.
          </span>
        </div>
      </div>
    );
  }

  return (
    <>
      <ChatSearchTranscriptControls
        transcript={transcript}
        hasVideo={Boolean(video)}
        hasVisibleMatches={visibleMatches.length > 0}
        onInputKeyDown={handleInputKeyDown}
        onJumpToCurrent={jumpToCurrent}
      />
      {transcript.error && transcript.chunkCount > 0 && <div className="zenx-search-error">{transcript.error}</div>}
      {transcript.matchMode === 'nearby' && visibleMatches.length > 0 && (
        <span className="zenx-search-hint">No exact phrase match — showing moments with all words nearby.</span>
      )}
      <ChatSearchTranscriptList
        listRef={listRef}
        transcript={transcript}
        visibleMatches={visibleMatches}
        activeIndex={activeIndex}
        playingIndex={playingIndex}
        onScroll={handleListScroll}
        onHoverIndex={setSelectedIndex}
        onSeek={onSeek}
        onCopyMatch={copyMatch}
      />
    </>
  );
}
