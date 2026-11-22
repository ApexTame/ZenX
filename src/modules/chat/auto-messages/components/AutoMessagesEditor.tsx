import { EditorActions } from '~/UI/EditorActions';
import { EditorHeading } from '~/UI/EditorHeading';
import AddIcon from '~/assets/Icons/ControlIcons/AddIcon';
import { useId, useState } from 'react';
import { useModuleSetting } from '~/composables/useModuleSetting';
import { AutoMessageLimit, AutoMessagesSettingId } from '~/modules/chat/auto-messages/autoMessageRules';
import { AutoMessageRuleForm } from '~/modules/chat/auto-messages/components/AutoMessageRuleForm';
import { AutoMessageRuleRow } from '~/modules/chat/auto-messages/components/AutoMessageRuleRow';
import { AutoMessagesInfo } from '~/modules/chat/auto-messages/components/AutoMessagesInfo';
import { AutoMessagesTabs } from '~/modules/chat/auto-messages/components/AutoMessagesTabs';
import type { AutoMessagesTab } from '~/modules/chat/auto-messages/components/AutoMessagesTabs';
import { AutoMessagesStatus } from '~/modules/chat/auto-messages/components/AutoMessagesStatus';
import { useAutoMessagesEditor } from '~/modules/chat/auto-messages/useAutoMessagesEditor';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import '~/assets/Scss/modules/auto-messages.scss';

export function AutoMessagesEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const editor = useAutoMessagesEditor();
  const [tab, setTab] = useState<AutoMessagesTab>('Messages');
  const panelId = useId();
  const enabled = useModuleSetting(AutoMessagesSettingId) === true;
  return (
    <div className="zenx-auto-messages-editor zenx-editor-panel">
      <AutoMessagesTabs selected={tab} onSelect={setTab} panelId={panelId} />
      <div id={panelId} role="tabpanel" aria-label={tab}>
        {tab === 'Info' ? (
          <AutoMessagesInfo />
        ) : (
          <>
            <EditorHeading title="Your messages" description="Sent from your signed-in account.">
              <button
                className="zenx-settings-editor-button"
                disabled={
                  !enabled ||
                  editor.loading ||
                  editor.busy ||
                  editor.draft !== null ||
                  editor.rules.length >= AutoMessageLimit
                }
                onClick={editor.addRule}
              >
                <AddIcon aria-hidden="true" /> Add message
              </button>
            </EditorHeading>
            {enabled ? <AutoMessagesStatus /> : null}
            {editor.loading ? (
              <span className="zenx-auto-message-hint" role="status">
                Loading messages…
              </span>
            ) : (
              <div className="zenx-auto-message-rules">
                {editor.rules.map((rule) => (
                  <AutoMessageRuleRow
                    key={rule.id}
                    rule={rule}
                    disabled={!enabled || editor.busy || editor.draft !== null}
                    onEdit={() => editor.editRule(rule)}
                    onDelete={() => editor.removeRule(rule.id)}
                    onToggle={(value) => editor.toggleRule(rule, value)}
                  />
                ))}
                {!editor.rules.length && !editor.draft ? (
                  <span className="zenx-auto-message-empty">No messages yet. Add one to get started.</span>
                ) : null}
              </div>
            )}
            {editor.rules.length >= AutoMessageLimit ? (
              <span className="zenx-auto-message-hint">You can save up to {AutoMessageLimit} messages.</span>
            ) : null}
            {editor.draft ? (
              <AutoMessageRuleForm
                draft={editor.draft}
                editing={editor.rules.some(({ id }) => id === editor.draft?.id)}
                busy={!enabled || editor.busy}
                onUpdate={editor.updateDraft}
                onSave={editor.saveDraft}
                onCancel={editor.cancelDraft}
              />
            ) : null}
            {editor.error ? (
              <span className="zenx-auto-message-error" role="alert">
                {editor.error}
              </span>
            ) : null}
          </>
        )}
      </div>
      <EditorActions className="zenx-auto-message-actions">
        <button className="zenx-settings-editor-button" disabled={editor.busy} onClick={onClose}>
          Done
        </button>
      </EditorActions>
    </div>
  );
}
