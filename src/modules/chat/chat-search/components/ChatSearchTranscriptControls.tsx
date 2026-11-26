import { useMemo } from 'react';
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
  hasVisibleMatches: boolean;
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
  hasVisibleMatches,
  onInputKeyDown,
  onJumpToCurrent,
}: ChatSearchTranscriptControlsProps): React.JSX.Element {
  const trackOptions = useMemo<SelectOption<string>[]>(
    () => transcript.tracks.map((track) => ({ label: track.name, value: track.id })),
    [transcript.tracks],
  );
  const percent = Math.min(99, Math.max(0, Math.floor(transcript.progress * 100)));

  return (
    <div className="zenx-search-controls">
      <div className="search-bar">
        <SearchIcon aria-hidden="true" />
        <input
          autoFocus
          aria-label="Search spoken words in this VOD"
          placeholder="Search spoken words in this VOD…"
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
        {trackOptions.length > 0 && (
          <SelectBox
            ariaLabel="Caption language"
            value={transcript.selectedTrackId}
            options={trackOptions}
            onChange={transcript.selectTrack}
          />
        )}
        <SelectBox
          ariaLabel="Transcript result order"
          value={transcript.newestFirst ? 'newest' : 'oldest'}
          options={orderOptions}
          onChange={(value) => transcript.setNewestFirst(value === 'newest')}
        />
        {transcript.matches.length > 0 && hasVideo && (
          <Tooltip content="Scroll to current playback time">
            <button type="button" className="search-submit" onClick={onJumpToCurrent}>
              Current
            </button>
          </Tooltip>
        )}
        {hasVisibleMatches && <span className="zenx-transcript-shortcut-hint">↑ ↓ Enter to jump</span>}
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
