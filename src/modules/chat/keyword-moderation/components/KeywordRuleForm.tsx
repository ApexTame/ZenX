import { EditorHeading } from '~/UI/EditorHeading';
import { EditorActions } from '~/UI/EditorActions';
import DeleteIcon from '~/assets/Icons/ActionIcons/DeleteIcon';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import type { SelectOption } from '~/app/settings/components/inputs/SelectBox';
import Toggle from '~/app/settings/components/inputs/Toggle';
import {
  getKeywordPhraseError,
  supportsCrossChannelKeywordAction,
} from '~/modules/chat/keyword-moderation/keywordRules';
import { KeywordPhraseInput } from '~/modules/chat/keyword-moderation/components/KeywordPhraseInput';
import type { KeywordModerationRule, KeywordRuleAction, KeywordRuleScope } from '~/types/moderation';

const actionOptions: SelectOption<KeywordRuleAction>[] = [
  { label: 'Delete message', value: 'delete' },
  { label: 'Timeout user', value: 'timeout' },
  { label: 'Ban user', value: 'ban' },
];
const scopeOptions: SelectOption<KeywordRuleScope>[] = [
  { label: 'Selected channels', value: 'channel' },
  { label: 'All moderated channels', value: 'shared' },
];

interface KeywordRuleFormProps {
  draft: KeywordModerationRule;
  status: string;
  busy: boolean;
  onChange: (changes: Partial<KeywordModerationRule>) => void;
  onDelete: () => void;
  onSave: () => void;
  onCancel: () => void;
}

export function KeywordRuleForm({
  draft,
  status,
  busy,
  onChange,
  onDelete,
  onSave,
  onCancel,
}: KeywordRuleFormProps): React.JSX.Element {
  return (
    <div className="zenx-keyword-form zenx-editor-form zenx-editor-panel" inert={busy}>
      <EditorHeading title="Moderation rule">
        <span className="zenx-keyword-rule-toggle">
          <span>Enabled</span>
          <Toggle
            value={draft.enabled}
            label="Rule enabled"
            disabled={busy}
            onChange={(enabled) => onChange({ enabled })}
          />
        </span>
      </EditorHeading>
      <KeywordPhraseInput rule={draft} onChange={onChange} />
      <div className="zenx-keyword-form-row">
        <label>
          <span>Action</span>
          <SelectBox
            ariaLabel="Moderation action"
            value={draft.action}
            options={actionOptions}
            onChange={(action) => onChange({ action })}
          />
        </label>
        {draft.action === 'timeout' && (
          <label>
            <span>Timeout minutes</span>
            <input
              type="number"
              min={1}
              step={1}
              value={Number.isFinite(draft.timeoutMinutes) ? draft.timeoutMinutes : ''}
              onChange={(event) => onChange({ timeoutMinutes: event.target.valueAsNumber })}
            />
          </label>
        )}
        <label>
          <span>Applies to</span>
          <SelectBox
            ariaLabel="Rule channels"
            value={draft.scope}
            options={supportsCrossChannelKeywordAction(draft.action) ? scopeOptions : scopeOptions.slice(0, 1)}
            onChange={(scope) => onChange({ scope })}
          />
        </label>
      </div>
      {draft.scope === 'channel' ? (
        <label>
          <span>Channels</span>
          <input
            value={draft.channelSlug}
            placeholder="channel, another-channel"
            onChange={(event) => onChange({ channelSlug: event.target.value })}
          />
        </label>
      ) : (
        <span className="zenx-keyword-description">Uses the channels saved in Moderated Channels.</span>
      )}
      <label>
        <span>Note (optional)</span>
        <input
          value={draft.note}
          placeholder="Name this rule"
          onChange={(event) => onChange({ note: event.target.value })}
        />
      </label>
      {status && <div role="status">{status}</div>}
      <EditorActions className="zenx-editor-form-actions">
        <button
          className="zenx-settings-editor-button zenx-editor-delete"
          aria-label="Delete moderation rule"
          onClick={onDelete}
        >
          <DeleteIcon aria-hidden="true" /> Delete
        </button>
        <button className="zenx-settings-editor-button" onClick={onCancel}>
          Cancel
        </button>
        <button
          className="zenx-settings-editor-button primary"
          disabled={Boolean(getKeywordPhraseError(draft)) || busy}
          onClick={onSave}
        >
          {busy ? 'Saving…' : 'Save rule'}
        </button>
      </EditorActions>
    </div>
  );
}
