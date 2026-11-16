import { useEffect, useRef, useState } from 'react';
import { ComponentPortal } from '~/modules/mountComponent';
import { useChatContext } from '~/app/chat/ChatContext';
import type { useNuke, NukeDraft } from '../useNuke';

type NukeControls = ReturnType<typeof useNuke>;

function NukeReview({
  draft,
  confirm,
  close,
  busy,
}: {
  draft: NukeDraft;
  confirm: NukeControls['confirm'];
  close: () => void;
  busy: boolean;
}): React.JSX.Element {
  const targets =
    draft.args.action === 'delete'
      ? draft.messages
      : [...new Map(draft.messages.map((message) => [message.sender.id, message])).values()];
  const [selected, setSelected] = useState(() => new Set(targets.map((message) => message.id)));
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(targets.length / 25));
  const action =
    draft.args.action === 'timeout'
      ? `Time out for ${draft.args.timeoutMinutes} minutes`
      : draft.args.action === 'ban'
        ? 'Ban'
        : 'Delete';
  return (
    <>
      <div className="zenx-nuke-title">
        Review nuke · {targets.length} {draft.args.action === 'delete' ? 'messages' : 'users'}
      </div>
      <div>
        {draft.messages.length} matching messages in {draft.historyCount.toLocaleString()} collected messages.
      </div>
      <div className="zenx-nuke-pattern">{draft.args.pattern}</div>
      <div>
        {draft.args.target === 'username' ? 'Matching usernames' : 'Matching message text'} · {draft.args.mode} ·{' '}
        {draft.args.normalize ? 'normalized' : 'original text'}
      </div>
      {draft.args.watchSeconds > 0 && (
        <div>
          After confirmation, also match new messages for {draft.args.watchSeconds} seconds.
          {draft.args.action !== 'delete' && ' Excluded users stay excluded from this run.'}
        </div>
      )}
      <label>
        <input
          type="checkbox"
          checked={selected.size === targets.length && targets.length > 0}
          onChange={(event) => setSelected(new Set(event.target.checked ? targets.map((message) => message.id) : []))}
        />{' '}
        Select all targets
      </label>
      <div className="zenx-nuke-matches">
        {targets.slice(page * 25, page * 25 + 25).map((message) => (
          <label key={message.id} className="zenx-nuke-target">
            <input
              type="checkbox"
              checked={selected.has(message.id)}
              onChange={(event) =>
                setSelected((current) => {
                  const next = new Set(current);
                  if (event.target.checked) next.add(message.id);
                  else next.delete(message.id);
                  return next;
                })
              }
            />
            <span>
              <b>{message.sender.username}</b>
              <span className="zenx-nuke-message">{message.content}</span>
            </span>
          </label>
        ))}
        {!targets.length && (
          <div>
            No eligible history matches.{' '}
            {draft.args.watchSeconds > 0
              ? 'You can still start future matching.'
              : 'Try a different pattern or lookback.'}
          </div>
        )}
      </div>
      {pageCount > 1 && (
        <div className="zenx-nuke-actions">
          <button disabled={!page} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span>
            {page + 1} / {pageCount}
          </span>
          <button disabled={page + 1 === pageCount} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
      <div className="zenx-nuke-actions">
        <button disabled={busy || (!selected.size && !draft.args.watchSeconds)} onClick={() => confirm(selected)}>
          {action}
          {selected.size ? ` ${selected.size}` : ' · start watch'}
        </button>
        <button onClick={close}>Cancel review</button>
      </div>
      <div>Review exclusions carefully. Completed moderation cannot be undone here.</div>
    </>
  );
}

export function NukePanel({
  controls,
  onUsePattern,
}: {
  controls: NukeControls;
  onUsePattern: (pattern: string) => void;
}): React.JSX.Element | null {
  const { host, state } = useChatContext();
  const { draft, snapshot, suggestions, error, confirm, close, cancel } = controls;
  const panel = useRef<HTMLDivElement | null>(null);
  const active = snapshot?.phase === 'running' || snapshot?.phase === 'watching';
  const visible = Boolean(draft || snapshot || suggestions || error);
  useEffect(() => {
    if (!visible) return;
    const previous = host.ownerDocument.activeElement;
    panel.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [host, visible]);
  if (!visible) return null;
  return (
    <ComponentPortal target={host}>
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-label="Nuke moderation"
        className="zenx-nuke-panel"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            if (!active) close();
          }
        }}
      >
        <div className="zenx-nuke-title">Nuke · {state.channelSlug}</div>
        {error && <div role="alert">{error}</div>}
        {draft && <NukeReview key={draft.id} draft={draft} confirm={confirm} close={close} busy={active} />}
        {suggestions && (
          <>
            <div>Repeated patterns across multiple users</div>
            {!suggestions.length && <div>No repeated spam patterns found in collected chat.</div>}
            {suggestions.map((suggestion) => (
              <div key={suggestion.pattern} className="zenx-nuke-suggestion">
                <b>{suggestion.label}</b>
                <div>
                  {suggestion.messageCount} messages · {suggestion.userCount} users
                </div>
                <div className="zenx-nuke-pattern">{suggestion.pattern}</div>
                <div>
                  {suggestion.messages.slice(0, 3).map((message) => (
                    <div className="zenx-nuke-message" key={message.id}>
                      {message.sender.username}: {message.content}
                    </div>
                  ))}
                </div>
                <button onClick={() => onUsePattern(suggestion.pattern)}>Use pattern</button>
              </div>
            ))}
          </>
        )}
        {snapshot && (
          <div role="status" aria-live="polite">
            <div>
              {snapshot.phase === 'watching'
                ? 'Watching new messages'
                : snapshot.phase === 'running'
                  ? 'Applying moderation'
                  : `Nuke ${snapshot.phase}`}
            </div>
            <div>
              {snapshot.succeeded} succeeded · {snapshot.failed} failed · {snapshot.pending} queued
            </div>
            {snapshot.total > 0 && (
              <progress
                value={snapshot.succeeded + snapshot.failed}
                max={snapshot.total}
                aria-label="Moderation progress"
              />
            )}
            {snapshot.error && <div>{snapshot.error}</div>}
          </div>
        )}
        <div className="zenx-nuke-actions">
          {active ? <button onClick={cancel}>Stop nuke</button> : !draft && <button onClick={close}>Close</button>}
        </div>
      </div>
    </ComponentPortal>
  );
}
