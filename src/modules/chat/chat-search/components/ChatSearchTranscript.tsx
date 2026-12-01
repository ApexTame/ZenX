import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent, UIEvent } from 'react';
import CaptionsIcon from '~/assets/Icons/ModuleIcons/CaptionsIcon';
import { ChatSearchTranscriptControls } from '~/modules/chat/chat-search/components/ChatSearchTranscriptControls';
import { ChatSearchTranscriptList } from '~/modules/chat/chat-search/components/ChatSearchTranscriptList';
import { formatSearchTime } from '~/modules/chat/chat-search/core/searchTime';
import { findSectionIndexAtTime } from '~/modules/chat/chat-search/core/transcript/sectionDetector';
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

function findPlayingRowIndex(matches: TranscriptMatch[], playbackTime: number | null): number {
  if (playbackTime === null || !matches.length) return -1;

  let bestIndex = -1;
  let bestDistance = Infinity;

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i]!;
    if (playbackTime >= match.time - TranscriptSeekLeadInSeconds && playbackTime <= match.end + 2) return i;
    const distance = playbackTime - (match.time - TranscriptSeekLeadInSeconds);
    if (distance >= 0 && distance <= 16 && distance < bestDistance) {
      bestDistance = distance;
      bestIndex = i;
    }
  }

  return bestIndex;
}

function findPlayingSectionIndex(sections: TranscriptSection[], playbackTime: number | null): number {
  return playbackTime === null ? -1 : findSectionIndexAtTime(sections, playbackTime);
}

function findClosestMatchIndex(matches: TranscriptMatch[], targetTime: number): number {
  if (!matches.length) return -1;

  let bestIndex = 0;
  let bestDistance = Infinity;

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i]!;
    const effectiveStart = Math.max(0, match.time - TranscriptSeekLeadInSeconds);
    if (targetTime >= effectiveStart && targetTime <= match.end + 2) return i;
    const distance = Math.abs(effectiveStart - targetTime);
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
  const showingSections = transcript.viewMode === 'sections';
  const viewKey = `${transcript.query}\0${transcript.newestFirst ? 1 : 0}\0${transcript.activeTrack?.id ?? ''}\0${showingSections ? 1 : 0}`;
  const [viewState, setViewState] = useState({ key: viewKey, selected: 0, visible: InitialVisibleCount });
  const [expandedSectionId, setExpandedSectionId] = useState<string | null>(null);
  const [playbackTime, setPlaybackTime] = useState<number | null>(() =>
    video && Number.isFinite(video.currentTime) ? video.currentTime : null,
  );
  const listRef = useRef<HTMLDivElement>(null);
  const scrollTargetRef = useRef<{ index: number; block: ScrollLogicalPosition } | null>(null);

  const selectedIndex = viewState.key === viewKey ? viewState.selected : 0;
  const visibleCount = viewState.key === viewKey ? viewState.visible : InitialVisibleCount;

  useEffect(() => {
    if (!isVod || !video) return;
    const sync = (): void => {
      if (!Number.isFinite(video.currentTime)) return;
      const time = video.currentTime;
      const next = showingSections
        ? (transcript.visibleSections[findSectionIndexAtTime(transcript.visibleSections, time)]?.start ?? time)
        : Math.floor(time);
      setPlaybackTime((current) => (current === next ? current : next));
    };
    sync();
    video.addEventListener('timeupdate', sync);
    video.addEventListener('seeked', sync);
    return (): void => {
      video.removeEventListener('timeupdate', sync);
      video.removeEventListener('seeked', sync);
    };
  }, [isVod, video, showingSections, transcript.visibleSections]);

  const visibleMatches = useMemo(() => transcript.matches.slice(0, visibleCount), [transcript.matches, visibleCount]);
  const visibleSections = transcript.visibleSections;
  const totalItems = showingSections ? visibleSections.length : transcript.matches.length;
  const renderedItems = showingSections ? visibleSections.length : visibleMatches.length;
  const activeIndex = renderedItems ? Math.min(selectedIndex, renderedItems - 1) : -1;

  const playingIndex = useMemo(() => {
    if (showingSections) return findPlayingSectionIndex(visibleSections, playbackTime);
    return transcript.matchMode === 'browse' ? findPlayingRowIndex(visibleMatches, playbackTime) : -1;
  }, [playbackTime, showingSections, transcript.matchMode, visibleMatches, visibleSections]);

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
      ? findPlayingSectionIndex(visibleSections, video.currentTime)
      : findClosestMatchIndex(transcript.matches, video.currentTime);
    if (targetIndex < 0) return;

    scrollTargetRef.current = { index: targetIndex, block: 'center' };
    setViewState((current) => {
      const currentVisible = current.key === viewKey ? current.visible : InitialVisibleCount;
      return { key: viewKey, selected: targetIndex, visible: Math.max(currentVisible, targetIndex + 24) };
    });
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (!renderedItems) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = Math.min(totalItems - 1, activeIndex + 1);
      setViewState((current) => {
        const currentVisible = current.key === viewKey ? current.visible : InitialVisibleCount;
        return {
          key: viewKey,
          selected: next,
          visible: !showingSections && next >= currentVisible ? currentVisible + VisiblePageSize : currentVisible,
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
        playingIndex={playingIndex}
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
