import { EditorActions } from '~/UI/EditorActions';
import { EditorHeading } from '~/UI/EditorHeading';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import Toggle from '~/app/settings/components/inputs/Toggle';
import { AutoMessageInput } from '~/modules/chat/auto-messages/components/AutoMessageInput';
import {
  autoMessageTriggers,
  getAutoMessageVariableError,
  isMessageTrigger,
} from '~/modules/chat/auto-messages/autoMessageRules';
import type { AutoMessageRule, AutoMessageTrigger } from '~/modules/chat/auto-messages/autoMessageRules';

const triggerOptions = [...autoMessageTriggers];
const matchHints: Partial<Record<AutoMessageTrigger, string>> = {
  contains: 'Reply when a message includes this text.',
  exact: 'Reply when the whole message matches.',
  command: 'Reply to this command, including when someone adds text after it.',
  pattern: 'Use * for any text and ? for one character. Example: hello *',
};

interface AutoMessageRuleFormProps {
  draft: AutoMessageRule;
  editing: boolean;
  busy: boolean;
  onUpdate: <Key extends keyof AutoMessageRule>(key: Key, value: AutoMessageRule[Key]) => void;
  onSave: () => void;
  onCancel: () => void;
}

export function AutoMessageRuleForm({
  draft,
  editing,
  busy,
  onUpdate,
  onSave,
  onCancel,
}: AutoMessageRuleFormProps): React.JSX.Element {
  return (
    <div className="zenx-auto-message-form">
      <EditorHeading title={editing ? 'Edit message' : 'New message'} />
      <fieldset disabled={busy}>
        <div className="zenx-auto-message-fields">
          <label>
            <span>Channel</span>
            <input
              value={draft.channel}
              placeholder="Channel name or Kick link"
              onChange={(event) => onUpdate('channel', event.currentTarget.value)}
            />
          </label>
          <div className="zenx-auto-message-field">
            <span>Trigger</span>
            <SelectBox
              value={draft.trigger}
              options={triggerOptions}
              ariaLabel="Message trigger"
              disabled={busy}
              onChange={(value) => onUpdate('trigger', value)}
            />
          </div>
        </div>
        {draft.trigger === 'interval' ? (
          <label>
            <span>Send every (minutes)</span>
            <input
              type="number"
              min={1}
              max={1440}
              value={Number.isFinite(draft.intervalMinutes) ? draft.intervalMinutes : ''}
              onChange={(event) => onUpdate('intervalMinutes', event.currentTarget.valueAsNumber)}
            />
            <span className="zenx-auto-message-hint">Runs while this channel is open.</span>
          </label>
        ) : null}
        {isMessageTrigger(draft.trigger) ? (
          <label>
            <span>{draft.trigger === 'command' ? 'Command' : 'Text to match'}</span>
            <input
              value={draft.match}
              maxLength={160}
              placeholder={
                draft.trigger === 'command' ? '!discord' : draft.trigger === 'pattern' ? 'hello *' : 'Text to match'
              }
              onChange={(event) => onUpdate('match', event.currentTarget.value)}
            />
            <span className="zenx-auto-message-hint">{matchHints[draft.trigger]}</span>
          </label>
        ) : null}
        <AutoMessageInput draft={draft} busy={busy} onUpdate={onUpdate} />
        <details className="zenx-auto-message-more">
          <summary>More options</summary>
          <div className="zenx-auto-message-fields">
            <label>
              <span>Title (optional)</span>
              <input
                value={draft.name}
                maxLength={60}
                placeholder="Name this message"
                onChange={(event) => onUpdate('name', event.currentTarget.value)}
              />
            </label>
            {draft.trigger !== 'interval' ? (
              <>
                <label>
                  <span>Only respond to (optional)</span>
                  <input
                    value={draft.username}
                    maxLength={51}
                    placeholder="Any username"
                    onChange={(event) => onUpdate('username', event.currentTarget.value)}
                  />
                </label>
                <label>
                  <span>Wait between replies (seconds)</span>
                  <input
                    type="number"
                    min={10}
                    max={86400}
                    value={Number.isFinite(draft.cooldownSeconds) ? draft.cooldownSeconds : ''}
                    onChange={(event) => onUpdate('cooldownSeconds', event.currentTarget.valueAsNumber)}
                  />
                </label>
              </>
            ) : null}
          </div>
          <span className="zenx-auto-message-hint">
            Your own messages are ignored. Only the first matching saved message responds.
          </span>
        </details>
        <div className="zenx-auto-message-field-heading">
          <span>Message enabled</span>
          <Toggle
            value={draft.enabled}
            label="Enable this message"
            disabled={busy}
            onChange={(value) => onUpdate('enabled', value)}
          />
        </div>
      </fieldset>
      <EditorActions className="zenx-auto-message-actions">
        <button className="zenx-settings-editor-button" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        <button
          className="zenx-settings-editor-button"
          disabled={busy || getAutoMessageVariableError(draft) !== null}
          onClick={onSave}
        >
          {busy ? 'Saving…' : 'Save message'}
        </button>
      </EditorActions>
    </div>
  );
}
