import SelectBox from '~/app/settings/components/inputs/SelectBox';
import { useId } from 'react';
import type { ChatSearchTimeRange as TimeRange } from '~/modules/chat/chat-search/useChatSearchTimeRange';

const timeModes = [
  { value: 'vod', label: 'VOD timestamp' },
  { value: 'local', label: 'Local time' },
] as const;

function ChatSearchTimeInput({ field, range }: { field: 'from' | 'to'; range: TimeRange }): React.JSX.Element {
  const inputId = useId();
  const from = field === 'from';
  return (
    <div className="zenx-chat-search-time-field">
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
    <div className="zenx-chat-search-time-range">
      <div className="zenx-chat-search-time-mode">
        <SelectBox
          ariaLabel="Search time mode"
          options={[...timeModes]}
          value={range.mode}
          disabled={!range.available}
          onChange={range.setMode}
        />
        <button type="button" onClick={range.reset}>
          Whole VOD
        </button>
      </div>
      <form
        className="zenx-chat-search-vod"
        onSubmit={(event) => {
          event.preventDefault();
          range.apply();
        }}
      >
        <ChatSearchTimeInput field="from" range={range} />
        <ChatSearchTimeInput field="to" range={range} />
        <button className="zenx-chat-search-user-submit" disabled={!range.canApply} type="submit">
          Apply
        </button>
      </form>
      {(range.error || range.mode === 'vod') && (
        <span
          className={range.error ? 'zenx-chat-search-time-error' : 'zenx-chat-search-time-hint'}
          role={range.error ? 'status' : undefined}
        >
          {range.error ?? 'VOD timestamps use hh:mm:ss, mm:ss, or seconds.'}
        </span>
      )}
    </div>
  );
}
