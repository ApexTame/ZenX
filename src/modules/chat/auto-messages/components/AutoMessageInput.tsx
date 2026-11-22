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
  const channel = normalizeChannelSlug(draft.channel);
  useEffect(() => () => window.cancelAnimationFrame(frame.current), []);

  const insert = (value: string): boolean => {
    const start = input.current?.selectionStart ?? draft.message.length;
    const end = input.current?.selectionEnd ?? start;
    const inserted = insertAutoMessageText(draft.message, value, start, end);
    if (inserted.message.length > 500) return false;
    onUpdate('message', inserted.message);
    window.cancelAnimationFrame(frame.current);
    frame.current = window.requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(inserted.caret, inserted.caret);
    });
    return true;
  };
  const selectEmote = (emote: ChatEmote): void => {
    if (emote.locked) return;
    if (!insert(emote.name)) return;
    const bindings = (draft.emotes ?? []).filter(({ name }) => name !== emote.name);
    onUpdate('emotes', emote.provider === 'kick' ? [...bindings, { id: emote.id, name: emote.name }] : bindings);
    setOpen(false);
  };

  return (
    <div className="zenx-auto-message-input">
      <label htmlFor={inputId}>
        <span className="zenx-auto-message-field-heading">
          <span>{draft.trigger === 'interval' ? 'Message' : 'Response'}</span>
          <span className="zenx-auto-message-hint">{draft.message.length}/500</span>
        </span>
      </label>
      <div className="zenx-auto-message-compose">
        <div className="zenx-auto-message-compose-tabs" role="group" aria-label="Message editor">
          <button aria-pressed={!open} disabled={busy} onClick={() => setOpen(false)}>
            Write
          </button>
          <button aria-pressed={open} disabled={busy || !channel} onClick={() => setOpen(true)}>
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
        {open && channel ? <AutoMessageEmotes key={channel} channel={channel} onSelect={selectEmote} /> : null}
      </div>
      {!open ? (
        <div className="zenx-auto-message-input-tools">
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
        <span className="zenx-auto-message-error" role="status">
          {variableError}
        </span>
      ) : null}
    </div>
  );
}
