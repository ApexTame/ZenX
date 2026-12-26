import SelectBox from '~/app/settings/components/inputs/SelectBox';
import type { SelectOption } from '~/app/settings/components/inputs/SelectBox';
import type { SearchTimeMode } from '~/modules/chat/chat-search/core/searchTypes';
import type { TimeRangeInput as TimeRange } from '~/modules/chat/chat-search/hooks/useTimeRange';
import { Tooltip } from '~/UI/Tooltip';

const timeModes: SelectOption<SearchTimeMode>[] = [
  { value: 'vod', label: 'VOD time' },
  { value: 'local', label: 'Local time' },
];

function ChatSearchTimeInput({ field, range }: { field: 'from' | 'to'; range: TimeRange }): React.JSX.Element {
  const from = field === 'from';

  return (
    <div className="zenx-input time-input" data-invalid={Boolean(range.error) || undefined}>
      <input
        aria-label={`VOD search ${from ? 'start' : 'end'} time`}
        aria-invalid={Boolean(range.error)}
        type={range.mode === 'local' ? 'time' : 'text'}
        step={1}
        title={range.mode === 'vod' ? 'Use hh:mm:ss, mm:ss, or seconds' : undefined}
        placeholder={from ? range.startLabel : range.endLabel}
        value={range[field]}
        onChange={(event) => (from ? range.setFrom : range.setTo)(event.currentTarget.value)}
      />
      <Tooltip content={`Use current playback time as ${from ? 'start' : 'end'}`}>
        <button
          type="button"
          className="time-now"
          aria-label={`Use current playback time as ${from ? 'start' : 'end'}`}
          disabled={!range.canUseCurrent}
          onClick={() => range.useCurrent(field)}
        >
          Now
        </button>
      </Tooltip>
    </div>
  );
}

export function ChatSearchTimeRange({ range }: { range: TimeRange }): React.JSX.Element {
  const hasEdits = Boolean(range.from || range.to || !range.wholeVod);

  return (
    <div className="time-range">
      <form
        className="time-row"
        onSubmit={(event) => {
          event.preventDefault();
          range.apply();
        }}
      >
        <ChatSearchTimeInput field="from" range={range} />
        <span className="time-sep" aria-hidden="true">
          –
        </span>
        <ChatSearchTimeInput field="to" range={range} />
        <SelectBox
          ariaLabel="Search time mode"
          options={timeModes}
          value={range.mode}
          disabled={!range.available}
          onChange={range.setMode}
        />
        <button className="search-submit" disabled={!range.canApply} type="submit">
          Apply
        </button>
        {hasEdits && (
          <Tooltip content="Reset to whole VOD">
            <button type="button" className="time-reset" onClick={range.reset}>
              Reset
            </button>
          </Tooltip>
        )}
      </form>
      {range.error && (
        <span className="time-hint" data-error="" role="status">
          {range.error}
        </span>
      )}
    </div>
  );
}
