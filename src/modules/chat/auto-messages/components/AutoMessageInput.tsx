import { useEffect, useId, useRef, useState } from 'react';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import { normalizeChannelSlug } from '~/lib/Kick/getChannel';
import { insertAutoMessageText } from '~/modules/chat/auto-messages/autoMessageEmotes';
import { AutoMessageEmotes } from '~/modules/chat/auto-messages/components/AutoMessageEmotes';
import { getAutoMessageVariables, getAutoMessageVariableError } from '~/modules/chat/auto-messages/autoMessageRules';
import type { AutoMessageRule } from '~/modules/chat/auto-messages/autoMessageRules';
import type { ChatEmote } from '~/types/emotes';

interface AutoMessageInputProps {
  draft: AutoMessageRule;
  busy: boolean;
  onUpdate: <Key extends keyof AutoMessageRule>(key: Key, value: AutoMessageRule[Key]) => void;
}

export function AutoMessageInput({ draft, busy, onUpdate }: AutoMessageInputProps): React.JSX.Element {
  const variableOptions = [
    { value: '', label: 'Insert variable' },
    ...getAutoMessageVariables(draft.trigger).map(({ value, label }) => ({ value, label })),
  ];
  const variableError = getAutoMessageVariableError(draft);
  const input = useRef<HTMLTextAreaElement>(null);
  const inputId = useId();
  const frame = useRef(0);
  const [open, setOpen] = useState(false);
  const [emoteError, setEmoteError] = useState('');
  const channel = normalizeChannelSlug(draft.channel);
  useEffect(() => () => window.cancelAnimationFrame(frame.current), []);

  const insert = (item: string | ChatEmote): void => {
    if (typeof item !== 'string' && item.locked) return;
    const value = typeof item === 'string' ? item : item.name;
    const start = input.current?.selectionStart ?? draft.message.length;
    const end = input.current?.selectionEnd ?? start;
    const inserted = insertAutoMessageText(draft.message, value, start, end);
    if (inserted.message.length > 500) return;
    if (typeof item !== 'string') {
      const bindings = draft.emotes ?? [];
      const current = bindings.find(({ name }) => name === value);
      const id = item.provider === 'kick' ? item.id : undefined;
      // Kick binds every occurrence by name. 7TV uses the unencoded word.
      const words = inserted.message.split(/\s+/u);
      if (current?.id !== id && words.indexOf(value) !== words.lastIndexOf(value)) {
        setEmoteError(`All copies of ${value} must use the same emote. Remove the others before switching.`);
        return;
      }
      const others = bindings.filter(({ name }) => name !== value);
      onUpdate('emotes', id ? [...others, { id, name: value }] : others);
      setOpen(false);
    }
    onUpdate('message', inserted.message);
    window.cancelAnimationFrame(frame.current);
    frame.current = window.requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(inserted.caret, inserted.caret);
    });
  };

  return (
    <div>
      <label htmlFor={inputId}>
        <span className="zenx-automessage-label">
          <span>{draft.trigger === 'interval' ? 'Message' : 'Response'}</span>
          <span className="zenx-automessage-hint">{draft.message.length}/500</span>
        </span>
      </label>
      <div className="zenx-automessage-compose">
        <div className="zenx-automessage-subtabs" role="group" aria-label="Message editor">
          <button aria-pressed={!open} disabled={busy} onClick={() => setOpen(false)}>
            Write
          </button>
          <button
            aria-pressed={open}
            disabled={busy || !channel}
            onClick={() => {
              setEmoteError('');
              setOpen(true);
            }}
          >
            Emotes
          </button>
        </div>
        <textarea
          id={inputId}
          hidden={open}
          ref={input}
          rows={3}
          value={draft.message}
          maxLength={500}
          placeholder="What should we send?"
          onChange={(event) => onUpdate('message', event.currentTarget.value)}
        />
        {open && channel ? <AutoMessageEmotes key={channel} channel={channel} onSelect={insert} /> : null}
      </div>
      {open && emoteError ? (
        <span className="zenx-automessage-error" role="status">
          {emoteError}
        </span>
      ) : null}
      {!open ? (
        <div className="zenx-automessage-tools">
          <SelectBox
            value=""
            options={variableOptions}
            ariaLabel="Insert variable"
            disabled={busy}
            onChange={(value) => {
              if (value) insert(value);
            }}
          />
        </div>
      ) : null}
      {variableError ? (
        <span className="zenx-automessage-error" role="status">
          {variableError}
        </span>
      ) : null}
    </div>
  );
}
