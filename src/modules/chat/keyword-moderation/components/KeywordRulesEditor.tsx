import { EditorHeading } from '~/UI/EditorHeading';
import AddIcon from '~/assets/Icons/ControlIcons/AddIcon';
import { KeywordRuleForm } from '~/modules/chat/keyword-moderation/components/KeywordRuleForm';
import { useKeywordRulesEditor } from '~/modules/chat/keyword-moderation/useKeywordRulesEditor';
import type { KeywordModerationRule } from '~/types/moderation';

function KeywordRuleRow({ rule, onEdit }: { rule: KeywordModerationRule; onEdit: () => void }): React.JSX.Element {
  const action = { delete: 'Delete', timeout: `${rule.timeoutMinutes}m timeout`, ban: 'Ban' }[rule.action];
  return (
    <button
      className="zenx-editor-list-row"
      onClick={onEdit}
      aria-label={`Edit ${rule.note || rule.phrase}, ${rule.enabled ? 'enabled' : 'disabled'}`}
    >
      <span>
        <span className="zenx-editor-list-title">{rule.note || rule.phrase}</span>
        <span>
          {action} · {rule.scope === 'shared' ? 'All moderated channels' : rule.channelSlug}
        </span>
      </span>
      <span className={`zenx-keyword-state${rule.enabled ? ' enabled' : ''}`}>
        {rule.enabled ? 'Enabled' : 'Disabled'}
      </span>
    </button>
  );
}

export function KeywordRulesEditor(): React.JSX.Element {
  const editor = useKeywordRulesEditor();
  return (
    <div className="zenx-editor zenx-keyword-editor">
      {editor.draft ? (
        <KeywordRuleForm
          key={editor.draft.id}
          draft={editor.draft}
          status={editor.status}
          busy={editor.busy}
          onChange={editor.updateRule}
          onSave={() => void editor.saveRule()}
          onDelete={() => void editor.removeRule()}
          onCancel={editor.cancel}
        />
      ) : (
        <>
          <EditorHeading title="Moderation phrases" description="Delete, time out, or ban when a message matches.">
            <button className="zenx-settings-editor-button" disabled={!editor.ready} onClick={() => editor.editRule()}>
              <AddIcon aria-hidden="true" /> Add rule
            </button>
          </EditorHeading>
          {editor.status && <div role="status">{editor.status}</div>}
          {!editor.ready ? (
            <p>Loading rules…</p>
          ) : editor.rules.length ? (
            <div className="zenx-editor-list">
              {editor.rules.map((rule) => (
                <KeywordRuleRow key={rule.id} rule={rule} onEdit={() => editor.editRule(rule)} />
              ))}
            </div>
          ) : (
            <p className="zenx-editor-list-empty">No moderation rules yet.</p>
          )}
        </>
      )}
    </div>
  );
}
