import { useId } from 'react';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import type { SelectOption } from '~/app/settings/components/inputs/SelectBox';
import type { SearchTimeMode } from '~/modules/chat/chat-search/core/searchTypes';
import type { TimeRangeInput as TimeRange } from '~/modules/chat/chat-search/hooks/useTimeRange';

const timeModes: SelectOption<SearchTimeMode>[] = [
  { value: 'vod', label: 'VOD timestamp' },
  { value: 'local', label: 'Local time' },
];

function ChatSearchTimeInput({ field, range }: { field: 'from' | 'to'; range: TimeRange }): React.JSX.Element {
  const inputId = useId();
  const from = field === 'from';

  return (
    <div className="time-field">
      <div>
        <label htmlFor={inputId}>{from ? 'From' : 'To'}</label>
        <button
          type="button"
          aria-label={`Use current playback time as ${from ? 'start' : 'end'}`}
          disabled={!range.available}
          onClick={() => range.useCurrent(field)}
        >
          Current
        </button>
      </div>
      <input
        id={inputId}
        aria-label={`VOD search ${from ? 'start' : 'end'} time`}
        aria-invalid={Boolean(range.error)}
        type={range.mode === 'local' ? 'time' : 'text'}
        step={1}
        placeholder={from ? range.startLabel : range.endLabel}
        value={range[field]}
        onChange={(event) => (from ? range.setFrom : range.setTo)(event.currentTarget.value)}
      />
    </div>
  );
}

export function ChatSearchTimeRange({ range }: { range: TimeRange }): React.JSX.Element {
  return (
    <div className="time-range">
      <div className="time-mode">
        <SelectBox
          ariaLabel="Search time mode"
          options={timeModes}
          value={range.mode}
          disabled={!range.available}
          onChange={range.setMode}
        />
        <button type="button" onClick={range.reset}>
          Whole VOD
        </button>
      </div>
      <form
        className="time-inputs"
        onSubmit={(event) => {
          event.preventDefault();
          range.apply();
        }}
      >
        <ChatSearchTimeInput field="from" range={range} />
        <ChatSearchTimeInput field="to" range={range} />
        <button className="search-submit" disabled={!range.canApply} type="submit">
          Apply
        </button>
      </form>
      {(range.error || range.mode === 'vod') && (
        <span className="time-hint" data-error={range.error ? '' : undefined} role={range.error ? 'status' : undefined}>
          {range.error ?? 'VOD timestamps use hh:mm:ss, mm:ss, or seconds.'}
        </span>
      )}
    </div>
  );
}
