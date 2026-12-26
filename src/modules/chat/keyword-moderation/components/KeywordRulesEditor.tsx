import AddIcon from '~/assets/Icons/ControlIcons/AddIcon';
import { retryKeywordRules } from '~/db/chatData';
import { EditorPanel } from '~/UI/EditorPanel';
import { useKeywordRulesEditor } from '../useKeywordRulesEditor';
import { KeywordRuleForm } from './KeywordRuleForm';
import { KeywordRuleRow } from './KeywordRuleRow';

export function KeywordRulesEditor(): React.JSX.Element {
  const editor = useKeywordRulesEditor();

  return (
    <EditorPanel
      variant="plain"
      className="zenx-keywords"
      title={editor.draft ? undefined : 'Keyword rules'}
      description={editor.draft ? undefined : 'Automatically delete, time out, or ban matching messages.'}
      headerAction={
        editor.draft ? undefined : (
          <button
            type="button"
            className="zenx-editor-button"
            disabled={!editor.ready}
            onClick={() => editor.editRule()}
          >
            <AddIcon aria-hidden="true" /> Add rule
          </button>
        )
      }
    >
      {editor.loadFailed && (
        <div className="zenx-keywords-error" role="alert">
          Could not load rules. Keyword moderation is paused.{' '}
          <button type="button" className="zenx-editor-button" onClick={retryKeywordRules}>
            Retry
          </button>
        </div>
      )}
      {editor.draft ? (
        <KeywordRuleForm
          key={editor.draft.id}
          draft={editor.draft}
          isExisting={editor.isExistingDraft}
          status={editor.status}
          busy={editor.busy || !editor.ready}
          onChange={editor.updateRule}
          onDuplicate={() => editor.duplicateRule(editor.draft!)}
          onDelete={() => editor.removeRule()}
          onSave={() => editor.saveRule()}
          onCancel={editor.cancel}
        />
      ) : (
        <>
          {editor.status && (
            <div className="zenx-keywords-hint" role="status">
              {editor.status}
            </div>
          )}
          {editor.ready && (editor.rules.length > 3 || editor.query !== '') && (
            <input
              type="search"
              className="zenx-keywords-search"
              value={editor.query}
              placeholder="Filter rules…"
              aria-label="Filter keyword rules"
              onChange={(event) => editor.setQuery(event.target.value)}
            />
          )}
          {editor.loadFailed ? null : !editor.ready ? (
            <p className="zenx-editor-empty">Loading rules…</p>
          ) : editor.filteredRules.length ? (
            <div className="zenx-editor-list">
              {editor.filteredRules.map((rule) => (
                <KeywordRuleRow
                  key={rule.id}
                  rule={rule}
                  busy={editor.busy}
                  onEdit={() => editor.editRule(rule)}
                  onToggle={(enabled) => editor.toggleRule(rule, enabled)}
                />
              ))}
            </div>
          ) : (
            <p className="zenx-editor-empty">
              {editor.rules.length ? 'No rules match that filter.' : 'No keyword rules yet.'}
            </p>
          )}
        </>
      )}
    </EditorPanel>
  );
}
