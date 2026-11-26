import DeleteIcon from '~/assets/Icons/ActionIcons/DeleteIcon';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import type { SelectOption } from '~/app/settings/components/inputs/SelectBox';
import Toggle from '~/app/settings/components/inputs/Toggle';
import type { ProtectedRoleLevel } from '~/common/chat/protectedRoles';
import type { KeywordModerationRule, KeywordRuleAction } from '~/types/moderation';
import { EditorActions } from '~/UI/EditorActions';
import { EditorHeading } from '~/UI/EditorHeading';
import { formatTimeoutLabel, getPhraseError, getRuleProtectRoles, MaxKeywordTimeoutMinutes } from '../rules';
import { KeywordChannelField } from './KeywordChannelField';
import { KeywordPatternField } from './KeywordPatternField';

const ActionOptions: SelectOption<KeywordRuleAction>[] = [
  { label: 'Delete message', value: 'delete', description: 'Remove the matching message.' },
  { label: 'Timeout user', value: 'timeout', description: 'Temporarily time out the user.' },
  { label: 'Ban user', value: 'ban', description: 'Permanently ban the user.' },
];

const ProtectOptions: SelectOption<ProtectedRoleLevel>[] = [
  { label: 'None', value: 'mods', description: 'Only skip mods and staff.' },
  { label: 'VIPs, OGs & Founders', value: 'vips', description: 'Skip VIPs, OGs, and Founders.' },
  { label: 'VIPs, OGs, Founders & Subs', value: 'subs', description: 'Skip VIPs, OGs, Founders, and Subs.' },
];

const TimeoutPresets = [1, 5, 10, 60, 1440];

interface KeywordRuleFormProps {
  draft: KeywordModerationRule;
  isExisting: boolean;
  status: string;
  busy: boolean;
  onChange: (changes: Partial<KeywordModerationRule>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onSave: () => void;
  onCancel: () => void;
}

export function KeywordRuleForm({
  draft,
  isExisting,
  status,
  busy,
  onChange,
  onDuplicate,
  onDelete,
  onSave,
  onCancel,
}: KeywordRuleFormProps): React.JSX.Element {
  return (
    <div className="zenx-keywords-form zenx-editor-form zenx-editor-panel" inert={busy}>
      <EditorHeading title={isExisting ? 'Edit rule' : 'New rule'}>
        <span className="zenx-keywords-toggle">
          <span>Enabled</span>
          <Toggle
            value={draft.enabled}
            label="Rule enabled"
            disabled={busy}
            onChange={(enabled) => onChange({ enabled })}
          />
        </span>
      </EditorHeading>

      <KeywordPatternField rule={draft} onChange={onChange} />

      <div className="zenx-keywords-grid">
        <label>
          <span>Action</span>
          <SelectBox
            ariaLabel="Moderation action"
            value={draft.action}
            options={ActionOptions}
            onChange={(action) => onChange({ action })}
          />
        </label>
        <label>
          <span>Protected chatters</span>
          <SelectBox
            ariaLabel="Protected chatters"
            value={getRuleProtectRoles(draft)}
            options={ProtectOptions}
            onChange={(protectRoles) => onChange({ protectRoles })}
          />
        </label>
      </div>

      {draft.action === 'timeout' && (
        <div className="zenx-keywords-timeout">
          <div className="zenx-keywords-presets">
            {TimeoutPresets.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className="zenx-keywords-preset"
                data-active={draft.timeoutMinutes === minutes || undefined}
                onClick={() => onChange({ timeoutMinutes: minutes })}
              >
                {formatTimeoutLabel(minutes)}
              </button>
            ))}
          </div>
          <label>
            <span>Timeout minutes</span>
            <input
              type="number"
              min={1}
              max={MaxKeywordTimeoutMinutes}
              step={1}
              value={Number.isFinite(draft.timeoutMinutes) ? draft.timeoutMinutes : ''}
              onChange={(event) => onChange({ timeoutMinutes: event.target.valueAsNumber })}
            />
          </label>
        </div>
      )}

      <KeywordChannelField rule={draft} disabled={busy} onChange={onChange} />

      <div className="zenx-keywords-grid">
        <label>
          <span>Rule name (optional)</span>
          <input
            value={draft.note}
            placeholder="Scam links names"
            onChange={(event) => onChange({ note: event.target.value })}
          />
        </label>
        {draft.action !== 'delete' && (
          <label>
            <span>Reason (optional)</span>
            <input
              value={draft.reason ?? ''}
              placeholder="Blocked phrase"
              onChange={(event) => onChange({ reason: event.target.value })}
            />
          </label>
        )}
      </div>

      {status && (
        <div className="zenx-keywords-error" role="status">
          {status}
        </div>
      )}

      <EditorActions>
        {isExisting && (
          <button
            type="button"
            className="zenx-editor-button zenx-editor-delete"
            aria-label="Delete rule"
            onClick={onDelete}
          >
            <DeleteIcon aria-hidden="true" /> Delete
          </button>
        )}
        {isExisting && (
          <button type="button" className="zenx-editor-button" onClick={onDuplicate}>
            Duplicate
          </button>
        )}
        <button type="button" className="zenx-editor-button" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="zenx-editor-button"
          data-primary=""
          disabled={Boolean(getPhraseError(draft)) || busy}
          onClick={onSave}
        >
          {busy ? 'Saving…' : 'Save rule'}
        </button>
      </EditorActions>
    </div>
  );
}
