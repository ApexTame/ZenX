import { memo } from 'react';
import { EditorControl } from '~/app/settings/components/EditorControl';
import { ModuleControl } from '~/app/settings/components/ModuleControl';
import type { SettingsEditorModule, SettingsModuleGroup } from '~/app/settings/settings';
import { useModuleSetting } from '~/composables/useModuleSetting';
import type { ModuleDefinition } from '~/modules/moduleDefinition';

interface ModuleGroupProps {
  group: SettingsModuleGroup;
  definitions: Record<string, ModuleDefinition>;
  moduleNoticeIds: Set<string>;
  parentDisabled?: boolean;
  onEditorOpen: (module: SettingsEditorModule) => void;
}

function hasDescendantNotice(children: SettingsModuleGroup[], moduleNoticeIds: Set<string>): boolean {
  for (const child of children) {
    if (moduleNoticeIds.has(child.module.id)) return true;
    if (child.children.length && hasDescendantNotice(child.children, moduleNoticeIds)) return true;
  }
  return false;
}

const ModuleParentGroup = memo(function ModuleParentGroup({
  group,
  definitions,
  moduleNoticeIds,
  parentDisabled = false,
  onEditorOpen,
}: ModuleGroupProps): React.JSX.Element {
  const { module, children } = group;
  const storedValue = useModuleSetting(module.id);
  const currentValue = storedValue ?? module.defaultValue;
  const enabled =
    module.control === 'SELECT'
      ? currentValue !== 'disabled'
      : typeof currentValue === 'boolean'
        ? currentValue
        : Boolean(module.defaultValue);
  const expanded = enabled && !parentDisabled;
  const notice = moduleNoticeIds.has(module.id) || (!expanded && hasDescendantNotice(children, moduleNoticeIds));

  return (
    <div className="zenx-options-group" data-expanded={expanded || undefined}>
      {module.control === 'EDITOR' ? (
        <EditorControl
          module={module}
          definitions={definitions}
          notice={notice}
          parentDisabled={parentDisabled}
          onOpen={onEditorOpen}
        />
      ) : (
        <ModuleControl module={module} definitions={definitions} notice={notice} parentDisabled={parentDisabled} />
      )}

      <div
        className="zenx-options-submodules"
        role="group"
        aria-label={`${module.label} options`}
        aria-hidden={!expanded}
        inert={!expanded}
      >
        <div>
          <div>
            {children.map((child) => (
              <ModuleGroup
                key={child.module.id}
                group={child}
                definitions={definitions}
                moduleNoticeIds={moduleNoticeIds}
                parentDisabled={!expanded}
                onEditorOpen={onEditorOpen}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});

export const ModuleGroup = memo(function ModuleGroup({
  group,
  definitions,
  moduleNoticeIds,
  parentDisabled = false,
  onEditorOpen,
}: ModuleGroupProps): React.JSX.Element {
  if (group.children.length) {
    return (
      <ModuleParentGroup
        group={group}
        definitions={definitions}
        moduleNoticeIds={moduleNoticeIds}
        parentDisabled={parentDisabled}
        onEditorOpen={onEditorOpen}
      />
    );
  }

  const { module } = group;
  const notice = moduleNoticeIds.has(module.id);

  if (module.control === 'EDITOR') {
    return (
      <EditorControl
        module={module}
        definitions={definitions}
        notice={notice}
        parentDisabled={parentDisabled}
        onOpen={onEditorOpen}
      />
    );
  }

  return <ModuleControl module={module} definitions={definitions} notice={notice} parentDisabled={parentDisabled} />;
});
