import type { MouseEvent, RefObject, UIEvent } from 'react';
import CopyIcon from '~/assets/Icons/ActionIcons/CopyIcon';
import LoadingIcon from '~/assets/Icons/ControlIcons/LoadingIcon';
import CaptionsIcon from '~/assets/Icons/ModuleIcons/CaptionsIcon';
import { formatSearchTime } from '~/modules/chat/chat-search/core/searchTime';
import type { TranscriptHighlight, TranscriptMatch } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type { VodTranscriptState } from '~/modules/chat/chat-search/hooks/useVodTranscript';
import { Tooltip } from '~/UI/Tooltip';

interface ChatSearchTranscriptListProps {
  listRef: RefObject<HTMLDivElement | null>;
  transcript: VodTranscriptState;
  visibleMatches: TranscriptMatch[];
  activeIndex: number;
  playingIndex: number;
  onScroll: (event: UIEvent<HTMLDivElement>) => void;
  onHoverIndex: (index: number) => void;
  onSeek: (seconds: number) => void;
  onCopyMatch: (event: MouseEvent<HTMLElement>, match: TranscriptMatch) => void;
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

export function ChatSearchTranscriptList({
  listRef,
  transcript,
  visibleMatches,
  activeIndex,
  playingIndex,
  onScroll,
  onHoverIndex,
  onSeek,
  onCopyMatch,
}: ChatSearchTranscriptListProps): React.JSX.Element {
  const hasQuery = Boolean(transcript.query.trim());

  return (
    <div ref={listRef} className="zenx-search-timeline" onScroll={onScroll}>
      {transcript.status === 'waiting' && (
        <div className="zenx-search-empty" role="status">
          <span className="empty-icon" data-loading="" aria-hidden="true">
            <LoadingIcon />
          </span>
          <span className="empty-title">Waiting for VOD playback…</span>
          <span className="empty-description">
            Start or refresh playback on this VOD so ZenX can read its caption tracks.
          </span>
        </div>
      )}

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
          <span className="empty-description">Matches will appear as soon as the first caption segments arrive.</span>
        </div>
      )}

      {transcript.status === 'ready' && visibleMatches.length === 0 && (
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

      {visibleMatches.length > 0 && (
        <div role="listbox" aria-label="Transcript matches">
          {visibleMatches.map((match, index) => {
            const selected = index === activeIndex;
            const playing = index === playingIndex;
            const formattedTime = formatSearchTime(match.time);
            return (
              <div
                key={match.id}
                data-index={index}
                data-selected={selected || undefined}
                data-playing={playing || undefined}
                className="zenx-transcript-item"
                role="option"
                aria-selected={selected}
                onMouseEnter={() => onHoverIndex(index)}
                onClick={() => onSeek(Math.floor(match.time))}
                onContextMenu={(event) => onCopyMatch(event, match)}
              >
                <Tooltip variant="chat" content="Jump to this moment">
                  <span className="timestamp">{formattedTime}</span>
                </Tooltip>
                <span className="snippet">{renderHighlightedSnippet(match.snippet, match.highlights)}</span>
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
            );
          })}
        </div>
      )}
    </div>
  );
}
