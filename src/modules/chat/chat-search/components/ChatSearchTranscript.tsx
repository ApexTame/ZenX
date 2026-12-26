import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent, UIEvent } from 'react';
import CaptionsIcon from '~/assets/Icons/ModuleIcons/CaptionsIcon';
import { ChatSearchTranscriptControls } from '~/modules/chat/chat-search/components/ChatSearchTranscriptControls';
import { ChatSearchTranscriptList } from '~/modules/chat/chat-search/components/ChatSearchTranscriptList';
import { formatSearchTime } from '~/modules/chat/chat-search/core/searchTime';
import { findSectionAtTime } from '~/modules/chat/chat-search/core/transcript/chapters';
import { TranscriptSeekLeadInSeconds } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type { TranscriptMatch, TranscriptSection } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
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

function findMatchIndex(matches: TranscriptMatch[], time: number, closest = false): number {
  let bestIndex = -1;
  let bestRank = Infinity;
  let bestDistance = Infinity;

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i]!;
    const elapsed = time - Math.max(0, match.time - TranscriptSeekLeadInSeconds);
    const playing = time >= match.time && time <= match.end;
    const nearby = elapsed >= 0 && time <= match.end + 2;
    if (!closest && !nearby && (elapsed < 0 || elapsed > 16)) continue;

    // A seek includes the lead-in, but an actual spoken line takes precedence in either sort order.
    const rank = playing ? 0 : nearby ? 1 : 2;
    const distance = nearby ? Math.abs(time - match.time) : Math.abs(elapsed);
    if (
      rank < bestRank ||
      (rank === bestRank &&
        (distance < bestDistance || (distance === bestDistance && match.id < matches[bestIndex]!.id)))
    ) {
      bestRank = rank;
      bestDistance = distance;
      bestIndex = i;
    }
  }

  return bestIndex;
}

function findPlayingSectionIndex(sections: TranscriptSection[], visible: TranscriptSection[], time: number): number {
  const owner = findSectionAtTime(sections, time);
  return owner ? visible.findIndex((section) => section.id === owner.id) : -1;
}

export function ChatSearchTranscript({
  isVod,
  video,
  transcript,
  onSeek,
  onCopy,
}: ChatSearchTranscriptProps): React.JSX.Element {
  const showingSections = transcript.viewMode === 'sections';
  const viewKey = `${transcript.query}\0${transcript.newestFirst ? 1 : 0}\0${transcript.activeTrack?.id ?? ''}\0${showingSections ? 1 : 0}`;
  const [viewState, setViewState] = useState({ key: viewKey, selected: 0, visible: InitialVisibleCount });
  const [expandedSectionId, setExpandedSectionId] = useState<string | null>(null);
  const [playingIndex, setPlayingIndex] = useState(-1);
  const listRef = useRef<HTMLDivElement>(null);
  const scrollTargetRef = useRef<{ index: number; block: ScrollLogicalPosition } | null>(null);

  if (viewState.key !== viewKey) setViewState({ key: viewKey, selected: 0, visible: InitialVisibleCount });
  const { selected: selectedIndex, visible: visibleCount } = viewState;
  const visibleMatches = useMemo(() => transcript.matches.slice(0, visibleCount), [transcript.matches, visibleCount]);
  const { sections, visibleSections, matchMode } = transcript;
  const totalItems = showingSections ? visibleSections.length : transcript.matches.length;
  const renderedItems = showingSections ? visibleSections.length : visibleMatches.length;
  const activeIndex = renderedItems ? Math.min(selectedIndex, renderedItems - 1) : -1;
  const highlightPlayback = isVod && (showingSections || matchMode === 'browse');

  useEffect(() => {
    if (!highlightPlayback || !video) return;
    const sync = (): void => {
      if (!Number.isFinite(video.currentTime)) return;
      const time = video.currentTime;
      setPlayingIndex(
        showingSections
          ? findPlayingSectionIndex(sections, visibleSections, time)
          : findMatchIndex(visibleMatches, time),
      );
    };
    sync();
    video.addEventListener('timeupdate', sync);
    video.addEventListener('seeked', sync);
    return (): void => {
      video.removeEventListener('timeupdate', sync);
      video.removeEventListener('seeked', sync);
    };
  }, [highlightPlayback, sections, showingSections, video, visibleMatches, visibleSections]);

  useLayoutEffect(() => {
    scrollTargetRef.current = null;
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [viewKey]);

  useLayoutEffect(() => {
    const pending = scrollTargetRef.current;
    if (!pending) return;
    scrollTargetRef.current = null;
    const item = listRef.current?.querySelector<HTMLElement>(`[data-index="${pending.index}"]`);
    item?.scrollIntoView({ block: pending.block });
  }, [viewState]);

  const setSelectedIndex = (next: number): void => {
    setViewState((current) => ({ ...current, selected: next }));
  };

  const seekToSpokenMatch = (time: number): void => {
    onSeek(Math.max(0, Math.floor(time - TranscriptSeekLeadInSeconds)));
  };

  const seekToSection = (section: TranscriptSection): void => {
    onSeek(Math.max(0, section.start));
  };

  const toggleExpandSection = (sectionId: string): void => {
    setExpandedSectionId((current) => (current === sectionId ? null : sectionId));
  };

  const searchTopic = (topic: string): void => {
    transcript.setQuery(topic);
  };

  const jumpToCurrent = (): void => {
    if (!video || !Number.isFinite(video.currentTime) || !totalItems) return;
    const targetIndex = showingSections
      ? findPlayingSectionIndex(sections, visibleSections, video.currentTime)
      : findMatchIndex(transcript.matches, video.currentTime, true);
    if (targetIndex < 0) return;

    scrollTargetRef.current = { index: targetIndex, block: 'center' };
    setViewState((current) => ({
      ...current,
      selected: targetIndex,
      visible: Math.max(current.visible, targetIndex + 24),
    }));
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (!renderedItems) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = event.key === 'ArrowDown' ? Math.min(totalItems - 1, activeIndex + 1) : Math.max(0, activeIndex - 1);
      scrollTargetRef.current = { index: next, block: 'nearest' };
      setViewState((current) => ({
        ...current,
        selected: next,
        visible: !showingSections && next >= current.visible ? current.visible + VisiblePageSize : current.visible,
      }));
      return;
    }

    if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      if (showingSections) {
        const section = visibleSections[activeIndex];
        if (section) seekToSection(section);
      } else {
        const target = visibleMatches[activeIndex];
        if (target) seekToSpokenMatch(target.time);
      }
    }
  };

  const handleListScroll = (event: UIEvent<HTMLDivElement>): void => {
    if (showingSections || visibleCount >= transcript.matches.length) return;
    const node = event.currentTarget;
    if (node.scrollTop + node.clientHeight >= node.scrollHeight - 240) {
      setViewState((current) => ({
        ...current,
        visible: Math.min(transcript.matches.length, current.visible + VisiblePageSize),
      }));
    }
  };

  const copyMatch = (event: MouseEvent<HTMLElement>, match: TranscriptMatch): void => {
    event.preventDefault();
    event.stopPropagation();
    const displayTime = Math.max(0, Math.floor(match.time - TranscriptSeekLeadInSeconds));
    onCopy(`[${formatSearchTime(displayTime)}] ${match.snippet}`, event.clientX, event.clientY);
  };

  const copySection = (event: MouseEvent<HTMLElement>, section: TranscriptSection): void => {
    event.preventDefault();
    event.stopPropagation();
    onCopy(`[${formatSearchTime(section.start)}] ${section.title}`, event.clientX, event.clientY);
  };

  if (!isVod) {
    return (
      <div className="zenx-search-timeline">
        <div className="zenx-search-empty">
          <span className="empty-icon" aria-hidden="true">
            <CaptionsIcon />
          </span>
          <span className="empty-title">VOD transcript &amp; sections</span>
          <span className="empty-description">
            Open a Kick VOD to browse automatic sections, search spoken words, and jump straight to the exact moment.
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
        hasVisibleItems={renderedItems > 0}
        showingSections={showingSections}
        onInputKeyDown={handleInputKeyDown}
        onJumpToCurrent={jumpToCurrent}
      />
      <ChatSearchTranscriptList
        listRef={listRef}
        transcript={transcript}
        showingSections={showingSections}
        visibleSections={visibleSections}
        visibleMatches={visibleMatches}
        activeIndex={activeIndex}
        playingIndex={highlightPlayback && video ? playingIndex : -1}
        expandedSectionId={expandedSectionId}
        onScroll={handleListScroll}
        onHoverIndex={setSelectedIndex}
        onToggleExpand={toggleExpandSection}
        onSearchTopic={searchTopic}
        onSeekMatch={seekToSpokenMatch}
        onSeekSection={seekToSection}
        onCopyMatch={copyMatch}
        onCopySection={copySection}
      />
    </>
  );
}
