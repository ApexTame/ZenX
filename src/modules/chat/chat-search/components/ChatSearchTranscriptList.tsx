import { Fragment } from 'react';
import type { MouseEvent, RefObject, UIEvent } from 'react';
import CopyIcon from '~/assets/Icons/ActionIcons/CopyIcon';
import ChevronRightIcon from '~/assets/Icons/ControlIcons/ChevronRightIcon';
import LoadingIcon from '~/assets/Icons/ControlIcons/LoadingIcon';
import CaptionsIcon from '~/assets/Icons/ModuleIcons/CaptionsIcon';
import { formatCompactSearchTime } from '~/modules/chat/chat-search/core/searchTime';
import { findSectionAtTime } from '~/modules/chat/chat-search/core/transcript/sectionDetector';
import { isExplicitMusicLine } from '~/modules/chat/chat-search/core/transcript/transcriptLexicon';
import { TranscriptSeekLeadInSeconds } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type {
  TranscriptHighlight,
  TranscriptLine,
  TranscriptMatch,
  TranscriptSection,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type { VodTranscriptState } from '~/modules/chat/chat-search/hooks/useVodTranscript';
import { Tooltip } from '~/UI/Tooltip';

interface ChatSearchTranscriptListProps {
  listRef: RefObject<HTMLDivElement | null>;
  transcript: VodTranscriptState;
  showingSections: boolean;
  visibleSections: TranscriptSection[];
  visibleMatches: TranscriptMatch[];
  activeIndex: number;
  playingIndex: number;
  expandedSectionId: string | null;
  onScroll: (event: UIEvent<HTMLDivElement>) => void;
  onHoverIndex: (index: number) => void;
  onToggleExpand: (sectionId: string) => void;
  onSearchTopic: (topic: string) => void;
  onSeekMatch: (time: number) => void;
  onSeekSection: (section: TranscriptSection) => void;
  onCopyMatch: (event: MouseEvent<HTMLElement>, match: TranscriptMatch) => void;
  onCopySection: (event: MouseEvent<HTMLElement>, section: TranscriptSection) => void;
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

function pickSectionMoments(lines: TranscriptLine[], section: TranscriptSection, maxMoments = 3): TranscriptLine[] {
  const span = lines.slice(section.firstLine, section.lastLine + 1).filter((line) => line.text.trim().length >= 24);
  if (span.length <= maxMoments) return span;

  const picked: TranscriptLine[] = [];
  const step = (span.length - 1) / (maxMoments - 1);
  for (let i = 0; i < maxMoments; i += 1) {
    const candidate = span[Math.round(i * step)];
    if (candidate && !picked.some((existing) => existing.id === candidate.id)) {
      picked.push(candidate);
    }
  }
  return picked;
}

function truncateMomentText(text: string, maxLength = 96): string {
  const trimmed = text.trim();
  return trimmed.length > maxLength ? `${trimmed.slice(0, maxLength - 1).trimEnd()}…` : trimmed;
}

export function ChatSearchTranscriptList({
  listRef,
  transcript,
  showingSections,
  visibleSections,
  visibleMatches,
  activeIndex,
  playingIndex,
  expandedSectionId,
  onScroll,
  onHoverIndex,
  onToggleExpand,
  onSearchTopic,
  onSeekMatch,
  onSeekSection,
  onCopyMatch,
  onCopySection,
}: ChatSearchTranscriptListProps): React.JSX.Element {
  const hasQuery = Boolean(transcript.query.trim());

  return (
    <div ref={listRef} className="zenx-search-timeline" onScroll={onScroll}>
      {transcript.status === 'unavailable' && (
        <div className="zenx-search-empty">
          <span className="empty-icon" aria-hidden="true">
            <CaptionsIcon />
          </span>
          <span className="empty-title">No captions available</span>
          <span className="empty-description">Kick did not include subtitle tracks for this VOD.</span>
        </div>
      )}

      {transcript.status === 'error' && transcript.chunkCount === 0 && (
        <div className="zenx-search-empty" data-error="" role="alert">
          <span className="empty-icon" aria-hidden="true">
            <CaptionsIcon />
          </span>
          <span className="empty-title">Could not load transcript</span>
          <span className="empty-description">{transcript.error ?? 'Try again in a moment.'}</span>
        </div>
      )}

      {transcript.status === 'loading' && transcript.chunkCount === 0 && (
        <div className="zenx-search-empty" role="status">
          <span className="empty-icon" data-loading="" aria-hidden="true">
            <LoadingIcon />
          </span>
          <span className="empty-title">Loading VOD captions…</span>
          <span className="empty-description">Matches and sections will appear as captions finish indexing.</span>
        </div>
      )}

      {transcript.status === 'ready' && showingSections && visibleSections.length === 0 && (
        <div className="zenx-search-empty">
          <span className="empty-icon" aria-hidden="true">
            <CaptionsIcon />
          </span>
          <span className="empty-title">No matching sections</span>
          <span className="empty-description">Try a different keyword or switch to the Transcript tab.</span>
        </div>
      )}

      {transcript.status === 'ready' && !showingSections && visibleMatches.length === 0 && (
        <div className="zenx-search-empty">
          <span className="empty-icon" aria-hidden="true">
            <CaptionsIcon />
          </span>
          <span className="empty-title">{hasQuery ? 'No spoken matches found' : 'No spoken captions in this VOD'}</span>
          <span className="empty-description">
            {hasQuery
              ? transcript.indexing
                ? 'Still indexing the rest of this VOD — new matches will appear automatically.'
                : 'Try fewer words or a different phrasing.'
              : 'Caption segments were empty for the selected language.'}
          </span>
        </div>
      )}

      {showingSections && visibleSections.length > 0 && (
        <div role="listbox" aria-label="VOD sections">
          {visibleSections.map((section, index) => {
            const selected = index === activeIndex;
            const playing = index === playingIndex;
            const expanded = expandedSectionId === section.id;
            const formattedTime = formatCompactSearchTime(section.start);
            const spanDuration = formatSectionDuration(Math.max(0, section.end - section.start));
            const hitCount = hasQuery ? (transcript.sectionHitCounts.get(section.id) ?? 0) : 0;
            const moments = expanded ? pickSectionMoments(transcript.lines, section) : [];

            return (
              <Fragment key={section.id}>
                <div
                  data-index={index}
                  data-selected={selected || undefined}
                  data-playing={playing || undefined}
                  data-expanded={expanded || undefined}
                  className="zenx-transcript-section"
                  role="option"
                  aria-selected={selected}
                  title={section.preview || undefined}
                  onMouseEnter={() => onHoverIndex(index)}
                  onClick={() => onSeekSection(section)}
                  onContextMenu={(event) => onCopySection(event, section)}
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
                      onClick={(event) => onCopySection(event, section)}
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
                            onClick={() => onSearchTopic(keyword)}
                          >
                            {keyword}
                          </button>
                        ))}
                      </div>
                    )}
                    {moments.length > 0 && (
                      <div className="section-moments">
                        {moments.map((moment) => (
                          <button
                            key={moment.id}
                            type="button"
                            className="moment-row"
                            onClick={() => onSeekMatch(moment.start)}
                          >
                            <span className="moment-time">{formatCompactSearchTime(moment.start)}</span>
                            <span className="moment-text">{truncateMomentText(moment.text)}</span>
                          </button>
                        ))}
                      </div>
                    )}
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
            const showGroupHeader =
              hasQuery && (transcript.exactCount > 0 || transcript.fuzzyCount > 0) && match.kind !== prev?.kind;
            const ownerSection =
              transcript.sections.length > 0 ? findSectionAtTime(transcript.sections, match.time) : null;
            const isLyrics = ownerSection?.kind === 'lyrics' || isExplicitMusicLine(match.snippet);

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
                  data-selected={selected || undefined}
                  data-playing={playing || undefined}
                  className="zenx-transcript-item"
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => onHoverIndex(index)}
                  onClick={() => onSeekMatch(match.time)}
                  onContextMenu={(event) => onCopyMatch(event, match)}
                >
                  <Tooltip variant="chat" content="Jump to this moment">
                    <span className="timestamp">{formattedTime}</span>
                  </Tooltip>
                  {isLyrics && <span className="kind-tag">Lyrics</span>}
                  <div className="match-body">
                    <span className="snippet">{renderHighlightedSnippet(match.snippet, match.highlights)}</span>
                    {hasQuery && ownerSection && <span className="section-tag">{ownerSection.title}</span>}
                  </div>
                  <Tooltip content="Copy snippet">
                    <button
                      type="button"
                      className="copy-button"
                      aria-label={`Copy transcript snippet at ${formattedTime}`}
                      onClick={(event) => onCopyMatch(event, match)}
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
