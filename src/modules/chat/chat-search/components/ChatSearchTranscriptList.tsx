import { Fragment } from 'react';
import type { MouseEvent, RefObject, UIEvent } from 'react';
import CopyIcon from '~/assets/Icons/ActionIcons/CopyIcon';
import ChevronRightIcon from '~/assets/Icons/ControlIcons/ChevronRightIcon';
import LoadingIcon from '~/assets/Icons/ControlIcons/LoadingIcon';
import CaptionsIcon from '~/assets/Icons/ModuleIcons/CaptionsIcon';
import { ChatSearchEmpty } from '~/modules/chat/chat-search/components/ChatSearchStatus';
import { formatCompactSearchTime, formatSearchTime } from '~/modules/chat/chat-search/core/searchTime';
import { findSectionAtTime } from '~/modules/chat/chat-search/core/transcript/chapters';
import { TranscriptSeekLeadInSeconds } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type {
  TranscriptHighlight,
  TranscriptMatch,
  TranscriptSection,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type { SearchPanelState } from '~/modules/chat/chat-search/hooks/useSearchPanel';
import type { VodTranscriptState } from '~/modules/chat/chat-search/hooks/useVodTranscript';
import { Tooltip } from '~/UI/Tooltip';

interface ChatSearchTranscriptListProps {
  listRef: RefObject<HTMLDivElement | null>;
  transcript: VodTranscriptState;
  showingSections: boolean;
  visibleMatches: TranscriptMatch[];
  activeIndex: number;
  playingIndex: number;
  expandedSectionId: string | null;
  onScroll: (event: UIEvent<HTMLDivElement>) => void;
  onHoverIndex: (index: number) => void;
  onToggleExpand: (sectionId: string) => void;
  onSeekMatch: (time: number) => void;
  onSeekSection: (section: TranscriptSection) => void;
  onCopy: SearchPanelState['copy'];
}

function renderHighlightedSnippet(snippet: string, highlights: TranscriptHighlight[]): React.JSX.Element {
  if (!highlights.length) return <>{snippet}</>;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  for (const range of highlights) {
    if (range.start > cursor) nodes.push(snippet.slice(cursor, range.start));
    nodes.push(<mark key={`${range.start}-${range.end}`}>{snippet.slice(range.start, range.end)}</mark>);
    cursor = range.end;
  }

  if (cursor < snippet.length) nodes.push(snippet.slice(cursor));
  return <>{nodes}</>;
}

function formatSectionDuration(seconds: number): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
}

export function ChatSearchTranscriptList({
  listRef,
  transcript,
  showingSections,
  visibleMatches,
  activeIndex,
  playingIndex,
  expandedSectionId,
  onScroll,
  onHoverIndex,
  onToggleExpand,
  onSeekMatch,
  onSeekSection,
  onCopy,
}: ChatSearchTranscriptListProps): React.JSX.Element {
  const { visibleSections, hasQuery } = transcript;

  return (
    <div ref={listRef} className="zenx-search-timeline zenx-search-results" onScroll={onScroll}>
      {transcript.status === 'unavailable' && (
        <ChatSearchEmpty icon={<CaptionsIcon />} title="No captions available">
          Kick did not include subtitle tracks for this VOD.
        </ChatSearchEmpty>
      )}

      {transcript.status === 'error' && (
        <ChatSearchEmpty icon={<CaptionsIcon />} title="Could not load transcript" status="error">
          {transcript.error ?? 'Try again in a moment.'}
        </ChatSearchEmpty>
      )}

      {transcript.status === 'loading' && (
        <ChatSearchEmpty icon={<LoadingIcon />} title="Loading VOD captions…" status="loading">
          Sections and transcript will appear once captions finish loading.
        </ChatSearchEmpty>
      )}

      {transcript.status === 'ready' && showingSections && visibleSections.length === 0 && (
        <ChatSearchEmpty icon={<CaptionsIcon />} title="No matching sections">
          Try a different keyword or switch to the Transcript tab.
        </ChatSearchEmpty>
      )}

      {transcript.status === 'ready' && !showingSections && visibleMatches.length === 0 && (
        <ChatSearchEmpty
          icon={<CaptionsIcon />}
          title={hasQuery ? 'No spoken matches found' : 'No spoken captions in this VOD'}
        >
          {hasQuery
            ? 'Try fewer words or a different phrasing.'
            : 'Caption segments were empty for the selected language.'}
        </ChatSearchEmpty>
      )}

      {showingSections && visibleSections.length > 0 && (
        <div role="listbox" aria-label="VOD sections">
          {visibleSections.map((section, index) => {
            const selected = index === activeIndex;
            const playing = index === playingIndex;
            const expanded = expandedSectionId === section.id;
            const formattedTime = formatCompactSearchTime(section.start);
            const spanDuration = formatSectionDuration(section.end - section.start);
            const hitCount = hasQuery ? (transcript.sectionHitCounts.get(section.id) ?? 0) : 0;
            const copySection = (event: MouseEvent<HTMLElement>): void =>
              onCopy(event, `[${formatSearchTime(section.start)}] ${section.title}`);

            return (
              <Fragment key={section.id}>
                <div
                  data-index={index}
                  data-playing={playing || undefined}
                  data-expanded={expanded || undefined}
                  className="zenx-transcript-section"
                  role="option"
                  aria-selected={selected}
                  title={section.preview || undefined}
                  onMouseEnter={() => onHoverIndex(index)}
                  onClick={() => onSeekSection(section)}
                  onContextMenu={copySection}
                >
                  <span className="timestamp">{formattedTime}</span>
                  <span className="section-title">{section.title}</span>
                  {section.kind === 'lyrics' && <span className="kind-tag">Lyrics</span>}
                  {hitCount > 0 ? (
                    <span className="hit-count">
                      {hitCount} {hitCount === 1 ? 'hit' : 'hits'}
                    </span>
                  ) : (
                    <span className="duration">{spanDuration}</span>
                  )}
                  <Tooltip content="Copy section timestamp">
                    <button
                      type="button"
                      className="copy-button"
                      aria-label={`Copy section ${section.title} at ${formattedTime}`}
                      onClick={copySection}
                    >
                      <CopyIcon aria-hidden="true" />
                    </button>
                  </Tooltip>
                  <Tooltip content={expanded ? 'Hide section preview' : 'Show topics & moments'}>
                    <button
                      type="button"
                      className="expand-button"
                      aria-expanded={expanded}
                      aria-label={expanded ? `Collapse ${section.title}` : `Expand ${section.title}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onToggleExpand(section.id);
                      }}
                    >
                      <ChevronRightIcon aria-hidden="true" />
                    </button>
                  </Tooltip>
                </div>

                {expanded && (
                  <div className="zenx-transcript-section-details">
                    {section.preview && <div className="section-quote">“{section.preview}”</div>}
                    {section.keywords.length > 0 && (
                      <div className="section-topics">
                        {section.keywords.map((keyword) => (
                          <button
                            key={keyword}
                            type="button"
                            className="topic-chip"
                            onClick={() => transcript.setQuery(keyword)}
                          >
                            {keyword}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="section-moments">
                      {section.moments.map((moment, momentIndex) => (
                        <button
                          key={`${section.id}-m-${momentIndex}`}
                          type="button"
                          className="moment-row"
                          onClick={() => onSeekMatch(moment.time)}
                        >
                          <span className="moment-time">{formatCompactSearchTime(moment.time)}</span>
                          <span className="moment-text">{moment.text}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </Fragment>
            );
          })}
        </div>
      )}

      {!showingSections && visibleMatches.length > 0 && (
        <div role="listbox" aria-label="Transcript matches">
          {visibleMatches.map((match, index) => {
            const selected = index === activeIndex;
            const playing = index === playingIndex;
            const displayTime = Math.max(0, Math.floor(match.time - TranscriptSeekLeadInSeconds));
            const formattedTime = formatCompactSearchTime(displayTime);
            const prev = index > 0 ? visibleMatches[index - 1] : null;
            const showGroupHeader = hasQuery && match.kind !== prev?.kind;
            const ownerSection = hasQuery ? findSectionAtTime(transcript.sections, match.time) : null;
            const isLyrics = match.speechKind === 'lyrics';
            const copyMatch = (event: MouseEvent<HTMLElement>): void =>
              onCopy(event, `[${formatSearchTime(displayTime)}] ${match.snippet}`);

            return (
              <Fragment key={match.id}>
                {showGroupHeader && (
                  <div className="zenx-transcript-group" role="presentation">
                    {match.kind === 'exact'
                      ? `Exact words (${transcript.exactCount.toLocaleString()})`
                      : `Closest matches (${transcript.fuzzyCount.toLocaleString()})`}
                  </div>
                )}
                <div
                  data-index={index}
                  data-playing={playing || undefined}
                  className="zenx-transcript-item"
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => onHoverIndex(index)}
                  onClick={() => onSeekMatch(match.time)}
                  onContextMenu={copyMatch}
                >
                  <Tooltip variant="chat" content="Jump to this moment">
                    <span className="timestamp">{formattedTime}</span>
                  </Tooltip>
                  {isLyrics && <span className="kind-tag">Lyrics</span>}
                  <div className="match-body">
                    <span className="snippet">{renderHighlightedSnippet(match.snippet, match.highlights)}</span>
                    {ownerSection && <span className="section-tag">{ownerSection.title}</span>}
                  </div>
                  <Tooltip content="Copy snippet">
                    <button
                      type="button"
                      className="copy-button"
                      aria-label={`Copy transcript snippet at ${formattedTime}`}
                      onClick={copyMatch}
                    >
                      <CopyIcon aria-hidden="true" />
                    </button>
                  </Tooltip>
                </div>
              </Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}
