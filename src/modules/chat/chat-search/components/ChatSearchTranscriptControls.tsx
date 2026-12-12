import type { KeyboardEvent } from 'react';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import type { SelectOption } from '~/app/settings/components/inputs/SelectBox';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import type { VodTranscriptState } from '~/modules/chat/chat-search/hooks/useVodTranscript';
import { Tooltip } from '~/UI/Tooltip';

interface ChatSearchTranscriptControlsProps {
  transcript: VodTranscriptState;
  hasVideo: boolean;
  hasVisibleItems: boolean;
  showingSections: boolean;
  onInputKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  onJumpToCurrent: () => void;
}

const orderOptions: SelectOption<'oldest' | 'newest'>[] = [
  { label: 'Earliest first', value: 'oldest' },
  { label: 'Latest first', value: 'newest' },
];

export function ChatSearchTranscriptControls({
  transcript,
  hasVideo,
  hasVisibleItems,
  showingSections,
  onInputKeyDown,
  onJumpToCurrent,
}: ChatSearchTranscriptControlsProps): React.JSX.Element {
  const percent = Math.min(99, Math.max(0, Math.floor(transcript.progress * 100)));
  const hasQuery = Boolean(transcript.query.trim());
  const hasSections = transcript.sections.length > 0;
  const sectionCount = hasQuery ? transcript.visibleSections.length : transcript.sections.length;

  return (
    <div className="zenx-search-controls">
      <div className="zenx-input search-bar">
        <SearchIcon aria-hidden="true" />
        <input
          autoFocus
          aria-label="Search spoken words or sections in this VOD"
          placeholder="Search spoken words or sections…"
          maxLength={256}
          value={transcript.query}
          onChange={(event) => transcript.setQuery(event.target.value)}
          onKeyDown={onInputKeyDown}
        />
        {transcript.query && (
          <button
            type="button"
            className="clear-button"
            aria-label="Clear transcript search"
            onClick={() => transcript.setQuery('')}
          >
            <CloseIcon aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="search-filters">
        {hasSections && (
          <div className="zenx-transcript-view-switch" role="tablist" aria-label="Transcript view">
            <button
              type="button"
              role="tab"
              aria-selected={showingSections}
              data-active={showingSections || undefined}
              onClick={() => transcript.setViewMode('sections')}
            >
              Sections
              <span className="count">{sectionCount}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!showingSections}
              data-active={!showingSections || undefined}
              onClick={() => transcript.setViewMode('transcript')}
            >
              Transcript
              {hasQuery && <span className="count">{transcript.matches.length}</span>}
            </button>
          </div>
        )}
        {!showingSections && transcript.chunkCount > 0 && (
          <SelectBox
            ariaLabel="Transcript result order"
            value={transcript.newestFirst ? 'newest' : 'oldest'}
            options={orderOptions}
            onChange={(value) => transcript.setNewestFirst(value === 'newest')}
          />
        )}
        {hasVisibleItems && hasVideo && (
          <Tooltip content={showingSections ? 'Scroll to current section' : 'Scroll to current playback time'}>
            <button type="button" className="search-submit" onClick={onJumpToCurrent}>
              Current
            </button>
          </Tooltip>
        )}
        {hasVisibleItems && <span className="zenx-transcript-shortcut-hint">↑ ↓ Enter</span>}
      </div>
      {transcript.indexing && transcript.totalSegments > 0 && (
        <div className="zenx-transcript-progress" aria-live="polite">
          <div className="progress-meta">
            <span>
              Indexing {transcript.activeTrack?.name ?? 'VOD'} captions… ({transcript.loadedSegments.toLocaleString()} /{' '}
              {transcript.totalSegments.toLocaleString()})
            </span>
            <span>{percent}%</span>
          </div>
          <div
            className="progress-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div style={{ transform: `scaleX(${transcript.progress})` }} />
          </div>
        </div>
      )}
    </div>
  );
}
