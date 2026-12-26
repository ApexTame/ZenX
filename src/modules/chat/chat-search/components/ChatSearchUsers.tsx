import { useState } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import type { SelectOption } from '~/app/settings/components/inputs/SelectBox';
import GlobeIcon from '~/assets/Icons/ChatIcons/GlobeIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import LoadingIcon from '~/assets/Icons/ControlIcons/LoadingIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import ProfileIcon from '~/assets/Icons/ModuleIcons/ProfileIcon';
import { normalizeChannelSlug } from '~/lib/Kick/getChannel';
import { ChatSearchUserProfile } from '~/modules/chat/chat-search/components/ChatSearchUserProfile';
import type { UserLookupScope } from '~/modules/chat/chat-search/core/searchTypes';
import type { SearchPanelState } from '~/modules/chat/chat-search/hooks/useSearchPanel';
import { useUserLookup } from '~/modules/chat/chat-search/hooks/useUserLookup';

interface ChatSearchUsersProps {
  channel: string;
  onCopy: SearchPanelState['copy'];
  onSeek: SearchPanelState['seek'];
}

const lookupScopeOptions: SelectOption<UserLookupScope>[] = [
  { label: 'Current channel', value: 'channel' },
  { label: 'All channels', value: 'global' },
];

export function ChatSearchUsers({ channel, onCopy, onSeek }: ChatSearchUsersProps): React.JSX.Element {
  const [scope, setScope] = useState<UserLookupScope>('channel');
  const [targetChannel, setTargetChannel] = useState('');
  const [username, setUsername] = useState('');
  const { state: chat } = useChatContext();
  const { state, search, clear, normalizedCurrent } = useUserLookup(channel);

  const hasUsername = Boolean(username.trim().replace(/^@/, ''));
  const resolvedChannel = scope === 'channel' ? normalizedCurrent : normalizeChannelSlug(targetChannel);
  const missingCurrent = scope === 'channel' && !resolvedChannel;
  const canSubmit = hasUsername && Boolean(resolvedChannel);

  const handleScopeChange = (nextScope: UserLookupScope): void => {
    setScope(nextScope);
    clear();
  };

  return (
    <>
      <form
        className="zenx-search-controls"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) search(username, scope, targetChannel);
        }}
      >
        <div className="search-row">
          <div className="zenx-input search-bar">
            <ProfileIcon aria-hidden="true" />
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
                className="clear-button"
                aria-label="Clear username"
                onClick={() => {
                  setUsername('');
                  clear();
                }}
              >
                <CloseIcon aria-hidden="true" />
              </button>
            )}
          </div>
          <button className="search-submit" type="submit" disabled={!canSubmit}>
            <SearchIcon aria-hidden="true" /> Search
          </button>
        </div>
        <div className="search-filters">
          <input
            className="zenx-input"
            aria-label="Channel"
            placeholder={scope === 'channel' ? channel || 'Current channel' : 'Channel'}
            maxLength={100}
            value={scope === 'channel' ? channel : targetChannel}
            disabled={scope === 'channel'}
            onChange={(event) => setTargetChannel(event.target.value)}
          />
          <SelectBox
            ariaLabel="User lookup scope"
            value={scope}
            options={lookupScopeOptions}
            onChange={handleScopeChange}
          />
        </div>
      </form>
      {state?.status === 'ready' ? (
        <ChatSearchUserProfile
          key={`${state.result.channel}:${state.result.sender.id}`}
          {...state.result}
          isCurrentChannel={state.result.channel === normalizedCurrent}
          onCopy={onCopy}
          onSeek={onSeek}
        />
      ) : (
        <div className="zenx-search-timeline">
          {!state && missingCurrent && (
            <div className="zenx-search-empty" role={chat.error ? 'alert' : 'status'}>
              <span className="empty-title">
                {chat.error ? 'Could not load the current channel' : 'Loading channel…'}
              </span>
              <span className="empty-description">Select All channels to enter a channel name.</span>
            </div>
          )}
          {!state && !missingCurrent && (
            <div className="zenx-search-empty">
              <span className="empty-icon" aria-hidden="true">
                {scope === 'global' ? <GlobeIcon /> : <ProfileIcon />}
              </span>
              <span className="empty-title">
                {scope === 'global' ? 'Find a user in any channel' : `Find a user in ${channel}`}
              </span>
              <span className="empty-description">
                {scope === 'global'
                  ? 'Enter a username and channel to see their profile, badges, follow date and time, and subscription.'
                  : 'See their profile, badges, follow date and time, subscription, and available messages.'}
              </span>
            </div>
          )}
          {state?.status === 'loading' && (
            <div className="zenx-search-empty" role="status">
              <span className="empty-icon" data-loading="" aria-hidden="true">
                <LoadingIcon />
              </span>
              <span className="empty-title">Looking up user…</span>
            </div>
          )}
          {state?.status === 'error' && (
            <div className="zenx-search-empty" data-error="" role="alert">
              <span className="empty-icon" aria-hidden="true">
                {scope === 'global' ? <GlobeIcon /> : <ProfileIcon />}
              </span>
              <span className="empty-title">{state.title}</span>
              <span className="empty-description">{state.error}</span>
            </div>
          )}
        </div>
      )}
    </>
  );
}
