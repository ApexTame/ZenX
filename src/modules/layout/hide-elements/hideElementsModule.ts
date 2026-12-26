import { getKickRoute } from '~/common/kickRoute';
import type { HostWatchOptions, ReactFiber } from '~/composables/UseReactHook';
import { hideElement } from '~/modules/layout/hide-elements/HideElement';
import {
  isChatPanel,
  isChatSendButton,
  isNavigationSearch,
  isPinnedKicks,
  isRecommendedChannels,
} from '~/modules/layout/hide-elements/nativeHiddenElements';
import { defineModules, toggle } from '~/modules/moduleDefinition';
import type { ModuleCategory } from '~/modules/moduleDefinition';

const isChatRoute = (): boolean =>
  getKickRoute(window.location.pathname, window.location.search, window.location.hostname).kind !== 'unknown';

const hideToggle = (
  category: ModuleCategory,
  label: string,
  description: string,
  matches: (props: Record<string, unknown>, fiber: ReactFiber) => boolean,
  options: HostWatchOptions,
  defaultValue = false,
) =>
  toggle({
    category,
    label,
    description,
    defaultValue,
    start: () => hideElement(matches, options),
  });

export default defineModules({
  'hide-search-bar': hideToggle(
    ['Layout', 'Navigation'],
    'Hide Search Bar',
    'Hides the search bar.',
    isNavigationSearch,
    { tag: ['form', 'div', 'a'] },
  ),
  'hide-left-sidebar': hideToggle(
    ['Layout', 'Sidebar'],
    'Hide Left Sidebar',
    'Hides the followed and recommended channel sidebar.',
    (props) => props.id === 'sidebar-wrapper',
    { id: 'sidebar-wrapper' },
  ),
  'hide-recommended-channels': hideToggle(
    ['Layout', 'Sidebar'],
    'Hide Recommended Channels',
    'Hides recommended channels from the sidebar.',
    isRecommendedChannels,
    { tag: 'section' },
  ),
  'hide-featured-stream': hideToggle(
    ['Layout', 'Browse'],
    'Hide Featured Stream',
    'Hides the featured stream carousel.',
    (props) => props['data-testid'] === 'carousel',
    { testId: 'carousel' },
  ),
  'hide-top-categories': hideToggle(
    ['Layout', 'Browse'],
    'Hide Top Categories',
    'Hides the top live categories.',
    (props) => props['data-testid'] === 'top-live-categories' || props['data-testid'] === 'categories-for-you',
    { testId: ['top-live-categories', 'categories-for-you'] },
  ),
  'hide-floating-player': hideToggle(
    ['Layout', 'Browse'],
    'Hide Floating Player',
    'Hides the floating player while browsing.',
    (props) => props.id === 'injected-embedded-channel-player',
    { id: 'injected-embedded-channel-player' },
  ),
  'hide-chat-panel': hideToggle(
    ['Layout', 'Chat'],
    'Hide Chat Panel',
    'Hides the chat panel beside streams and videos.',
    isChatPanel,
    { tag: ['aside', 'div'], enabled: isChatRoute },
  ),
  'hide-chat-input': hideToggle(
    ['Layout', 'Chat'],
    'Hide Chat Input',
    'Hides the chat input.',
    (props) => props.id === 'chat-input-wrapper',
    { id: 'chat-input-wrapper' },
  ),
  'hide-chat-Button': hideToggle(
    ['Layout', 'Chat'],
    'Hide Chat Button',
    'Hides the chat send button.',
    isChatSendButton,
    { tag: 'button', enabled: isChatRoute },
  ),
  'hide-channel-points': hideToggle(
    ['Layout', 'Chat'],
    'Hide Channel Points',
    'Hides the channel points button.',
    (props) => props['data-testid'] === 'channel-points-button',
    { testId: 'channel-points-button' },
  ),
  'hide-channel-notifications': hideToggle(
    ['Layout', 'Channel'],
    'Hide Notification Button',
    'Hides the channel notification bell.',
    (props) => props['aria-label'] === 'Turn on notifications' || props['aria-label'] === 'Turn off notifications',
    { tag: 'button', enabled: isChatRoute },
  ),
  'hide-follow-button': hideToggle(
    ['Layout', 'Channel'],
    'Hide Follow Button',
    'Hides the follow button on channel pages.',
    (props) => props['data-testid'] === 'follow-button',
    { testId: 'follow-button' },
  ),
  'hide-gift-subs-button': hideToggle(
    ['Layout', 'Channel'],
    'Hide Gift Subs Button',
    'Hides the gift subscriptions button on channel pages.',
    (props) => props['data-testid'] === 'gift-sub-button' || props['aria-label'] === 'Gift Subs',
    { tag: 'button', enabled: isChatRoute },
  ),
  'hide-subscribe-button': hideToggle(
    ['Layout', 'Channel'],
    'Hide Subscribe Button',
    'Hides Subscribe, even when already subscribed.',
    (props) =>
      props['data-testid'] === 'sub-button' ||
      props['aria-label'] === 'Subscribe' ||
      (typeof props['aria-label'] === 'string' && props['aria-label'].startsWith('Subscribed until')),
    { tag: 'button', enabled: isChatRoute },
  ),
  'hide-kicks-button': hideToggle(
    ['Layout', 'Navigation'],
    'Hide KICKs Button',
    'Hides the KICKs button from the top navigation.',
    (props) => props['data-testid'] === 'kicks-top-nav',
    { testId: 'kicks-top-nav' },
  ),
  'hide-gift-shop': hideToggle(
    ['Layout', 'Chat'],
    'Hide KICKs Gift Shop',
    'Hides the KICKs gift shop button.',
    (props) => props['data-testid'] === 'gift-shop-button',
    { testId: 'gift-shop-button' },
  ),
  'hide-pinned-kicks': hideToggle(
    ['Layout', 'Chat'],
    'Hide Pinned KICKs',
    'Hides pinned KICKs above the chat header.',
    isPinnedKicks,
    { tag: 'div', enabled: isChatRoute },
    true,
  ),
});
