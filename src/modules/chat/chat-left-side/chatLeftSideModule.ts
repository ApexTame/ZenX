import { loadModuleSettings, readToggleSetting } from '~/db/moduleSettings';
import { defineModule } from '~/modules/moduleDefinition';
import { setChatOnLeft, syncChatLeftRoute } from '~/modules/chat/chat-left-side/chatLeftSide';
import '~/assets/Scss/modules/chat-left-side.scss';

const ModuleId = 'chat-left-side';

// Apply the saved layout to Kick's loading placeholders before the React app mounts.
if (typeof document !== 'undefined') {
  loadModuleSettings().then(() => {
    if (readToggleSetting(ModuleId)) syncChatLeftRoute(document);
  });
}

export default defineModule(ModuleId, ['Chat', 'General'], {
  label: 'Chat on Left',
  description: 'Moves chat to the left side of the page.',
  effect: (enabled) => setChatOnLeft(document, enabled),
});
