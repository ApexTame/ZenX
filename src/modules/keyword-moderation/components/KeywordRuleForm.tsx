import { EditorHeading } from '~/UI/EditorHeading';
import { EditorActions } from '~/UI/EditorActions';
import DeleteIcon from '~/assets/Icons/ActionIcons/DeleteIcon';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import type { SelectOption } from '~/app/settings/components/inputs/SelectBox';
import Toggle from '~/app/settings/components/inputs/Toggle';
import { supportsCrossChannelKeywordAction } from '~/modules/keyword-moderation/keywordModeration';
import type {
  KeywordModerationRule,
  KeywordRuleAction,
  KeywordRuleMatchMode,
  KeywordRuleScope,
} from '~/types/moderation';

const matchOptions: SelectOption<KeywordRuleMatchMode>[] = [
  { label: 'Contains', value: 'contains' },
  { label: 'Exact phrase', value: 'exact' },
  { label: 'Advanced pattern', value: 'pattern' },
];
const actionOptions: SelectOption<KeywordRuleAction>[] = [
  { label: 'Delete message', value: 'delete' },
  { label: 'Timeout user', value: 'timeout' },
  { label: 'Ban user', value: 'ban' },
];
const scopeOptions: SelectOption<KeywordRuleScope>[] = [
  { label: 'All channels', value: 'shared' },
  { label: 'Current channel', value: 'channel' },
];
const currentChannelScopeOptions = scopeOptions.filter((option) => option.value === 'channel');

const matchDescriptions: Record<KeywordRuleMatchMode, string> = {
  contains: 'Matches when the phrase appears anywhere in a message. Links and capitalization are normalized.',
  exact: 'Matches only when the complete message is the same as the phrase.',
  pattern:
    'Matches flexible text using a regular expression. For example, free\\s+followers matches “free followers”, “free   followers”, and “FREE FOLLOWERS”.',
};
const currentChannelDescriptions: Record<KeywordRuleAction, string> = {
  delete: "Deletes the user's message with the Matched Phrase in the Current Channel.",
  timeout: 'Times out the user with the Matched Phrase in the Current Channel.',
  ban: 'Bans the user with the Matched Phrase in the Current Channel.',
};

function getSharedScopeDescription(action: KeywordRuleAction): string {
  const verb = action === 'timeout' ? 'Times out' : 'Bans';
  return `${verb} the user with the Matched Phrase in all channels you moderate. Add moderated channels in Profile.`;
}

interface KeywordRuleFormProps {
  draft: KeywordModerationRule;
  status: string;
  onDelete: () => void;
  onSave: () => void;
  onUpdate: <Key extends keyof KeywordModerationRule>(key: Key, value: KeywordModerationRule[Key]) => void;
}

export function KeywordRuleForm({
  draft,
  status,
  onDelete,
  onSave,
  onUpdate,
}: KeywordRuleFormProps): React.JSX.Element {
  return (
    <div className="zenx-keyword-form zenx-editor-panel">
      <EditorHeading
        title={draft.phrase.trim() || 'New moderation rule'}
        description={
          <>
            {draft.matchMode} · {draft.action}
          </>
        }
      >
        <button className="zenx-keyword-delete" aria-label="Delete moderation rule" onClick={onDelete}>
          <DeleteIcon aria-hidden="true" />
        </button>
      </EditorHeading>

      <div className="zenx-keyword-fields">
        <label>
          <span>Blocked phrase or pattern</span>
          <input
            value={draft.phrase}
            placeholder="discord.gg/viewbotfarm"
            onChange={(event) => onUpdate('phrase', event.target.value)}
          />
        </label>
        <label>
          <span>Optional note</span>
          <input
            value={draft.note}
            placeholder="Known scam link"
            onChange={(event) => onUpdate('note', event.target.value)}
          />
        </label>

        <div className="zenx-keyword-form-row">
          <label>
            <span>Match</span>
            <SelectBox
              value={draft.matchMode}
              options={matchOptions}
              onChange={(value) => onUpdate('matchMode', value)}
            />
            <span className="zenx-keyword-description">{matchDescriptions[draft.matchMode]}</span>
          </label>
          <label>
            <span>Action</span>
            <SelectBox value={draft.action} options={actionOptions} onChange={(value) => onUpdate('action', value)} />
          </label>
          <label>
            <span>Applies to</span>
            <SelectBox
              value={draft.scope}
              options={supportsCrossChannelKeywordAction(draft.action) ? scopeOptions : currentChannelScopeOptions}
              onChange={(value) => onUpdate('scope', value)}
            />
            <span className="zenx-keyword-description">
              {draft.scope === 'shared'
                ? getSharedScopeDescription(draft.action)
                : currentChannelDescriptions[draft.action]}
            </span>
          </label>
        </div>

        {draft.action === 'timeout' && (
          <label>
            <span>Timeout minutes</span>
            <input
              inputMode="numeric"
              value={String(draft.timeoutMinutes)}
              onChange={(event) => onUpdate('timeoutMinutes', Number(event.target.value.replace(/\D/gu, '')))}
            />
          </label>
        )}
        <div className="zenx-keyword-enabled">
          <div>
            <span className="zenx-keyword-enabled-title">Rule enabled</span>
            <span>Disable the rule to prevent it from taking action.</span>
          </div>
          <Toggle
            value={draft.enabled}
            label="Rule enabled"
            disabled={false}
            onChange={(value) => onUpdate('enabled', value)}
          />
        </div>
      </div>

      {status && <div className="zenx-keyword-status">{status}</div>}
      <EditorActions className="zenx-keyword-actions">
        <button className="primary" onClick={onSave}>
          Save rule
        </button>
      </EditorActions>
    </div>
  );
}
