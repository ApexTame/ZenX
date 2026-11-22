import { defineModules, editor, text } from '~/modules/moduleDefinition';
import { CustomHideElementsEditor } from '~/modules/layout/hide-elements/custom/components/CustomHideElementsEditor';
import { PickHiddenElementButton } from '~/modules/layout/hide-elements/custom/components/PickHiddenElementButton';
import { startCustomHiddenElements } from '~/modules/layout/hide-elements/custom/customHiddenElements';
import { stopElementPicker } from '~/modules/layout/hide-elements/custom/elementPicker';

export default defineModules(['Layout', 'Custom'], {
  'custom-hide-elements': text({
    label: 'Hide Custom Elements',
    description: 'Pick elements on Kick to hide them.',
    defaultValue: '',
    input: PickHiddenElementButton,
    effect: () => {
      const stopHiding = startCustomHiddenElements();
      return () => {
        stopElementPicker();
        stopHiding();
      };
    },
  }),
  'custom-hide-elements-editor': editor({
    label: 'Manage Hidden Elements',
    description: 'Manage the elements you have hidden on Kick.',
    placement: 'inline',
    buttonLabel: 'Manage',
    editor: CustomHideElementsEditor,
  }),
});
