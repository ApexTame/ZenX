import { useState } from 'react';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import ProfileIcon from '~/assets/Icons/ModuleIcons/ProfileIcon';
import { useChatSearchUser } from '~/modules/chat/chat-search/useChatSearchUser';
import { ChatSearchUserProfile } from '~/modules/chat/chat-search/components/ChatSearchUserProfile';
import type { ChatSearchPanelState } from '~/modules/chat/chat-search/useChatSearchPanel';

interface ChatSearchUsersProps {
  channel: string;
  onCopy: ChatSearchPanelState['copy'];
  onSeek: ChatSearchPanelState['seek'];
}

export function ChatSearchUsers({ channel, onCopy, onSeek }: ChatSearchUsersProps): React.JSX.Element {
  const [username, setUsername] = useState('');
  const { state, search, clear } = useChatSearchUser(channel);

  return (
    <>
      <form
        className="zenx-chat-search-controls"
        onSubmit={(event) => {
          event.preventDefault();
          search(username);
        }}
      >
        <div className="zenx-chat-search-user-search">
          <div className="zenx-chat-search-query">
            <ProfileIcon />
            <input
              autoFocus
              aria-label="Look up username"
              placeholder="Username"
              maxLength={100}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
            {username && (
              <button
                type="button"
                aria-label="Clear username"
                onClick={() => {
                  setUsername('');
                  clear();
                }}
              >
                <CloseIcon />
              </button>
            )}
          </div>
          <button className="zenx-chat-search-user-submit" type="submit" disabled={!username.trim().replace(/^@/, '')}>
            <SearchIcon /> Search
          </button>
        </div>
      </form>
      {state?.status === 'ready' ? (
        <ChatSearchUserProfile
          key={`${channel}:${state.result.sender.id}`}
          {...state.result}
          onCopy={onCopy}
          onSeek={onSeek}
        />
      ) : (
        <div className="zenx-chat-search-scroll">
          {!state && (
            <div className="zenx-chat-search-empty">
              <ProfileIcon />
              <span>Find a user in this channel.</span>
              <span>See their profile, badges, follow date, subscription, and available messages.</span>
            </div>
          )}
          {state?.status === 'loading' && (
            <div className="zenx-chat-search-empty" role="status">
              Loading user…
            </div>
          )}
          {state?.status === 'error' && (
            <div className="zenx-chat-search-error" role="alert">
              {state.error}
            </div>
          )}
        </div>
      )}
    </>
  );
}
