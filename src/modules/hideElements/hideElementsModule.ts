import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { hideElement } from '~/modules/hideElements/HideElement';

export const Modules = {
  'hide-search-bar': DefineModule('TOGGLE', {
    path: [Categorys.General, 'General'],
    label: 'Hide Search Bar',
    hint: 'Hide the search bar in the top navigation.',
    defaultValue: false,
    effect: (): (() => void) => hideElement('nav form'),
  }),
  'hide-left-sidebar': DefineModule('TOGGLE', {
    path: [Categorys.General, 'General'],
    label: 'Hide Left Sidebar',
    hint: 'Hide the followed and recommended channels sidebar.',
    defaultValue: false,
    effect: (): (() => void) => hideElement('#sidebar-wrapper'),
  }),
  'hide-recommended-channels': DefineModule('TOGGLE', {
    path: [Categorys.General, 'General'],
    label: 'Hide Recommended Channels',
    hint: 'Hide recommended channels without hiding followed channels.',
    defaultValue: false,
    effect: (): (() => void) =>
      hideElement('#sidebar-wrapper section:has([data-testid^="sidebar-recommended-channel"])'),
  }),
  'hide-featured-stream': DefineModule('TOGGLE', {
    path: [Categorys.General, 'General'],
    label: 'Hide Featured Stream',
    hint: 'Hide the featured stream carousel on the home page.',
    defaultValue: false,
    effect: (): (() => void) => hideElement('[data-testid="carousel"]'),
  }),
  'hide-top-categories': DefineModule('TOGGLE', {
    path: [Categorys.General, 'General'],
    label: 'Hide Top Categories',
    hint: 'Hide the top live categories row on the home page.',
    defaultValue: false,
    effect: (): (() => void) => hideElement('[data-testid="top-live-categories"]'),
  }),
  'hide-floating-player': DefineModule('TOGGLE', {
    path: [Categorys.General, 'General'],
    label: 'Hide Floating Player',
    hint: 'Hide the floating video player shown while browsing Kick.',
    defaultValue: false,
    effect: (): (() => void) => hideElement('#injected-embedded-channel-player'),
  }),
  'hide-chat-panel': DefineModule('TOGGLE', {
    path: [Categorys.General, 'General'],
    label: 'Hide Chat Panel',
    hint: 'Hide the chat panel beside streams and videos.',
    defaultValue: false,
    effect: (): (() => void) => hideElement('aside:has(#chatroom-messages)'),
  }),
  'hide-chat-input': DefineModule('TOGGLE', {
    path: [Categorys.General, 'General'],
    label: 'Hide Chat Input',
    hint: 'Hide the chat input box',
    defaultValue: false,
    effect: (): (() => void) => hideElement('#chat-input-wrapper'),
  }),
  'hide-chat-Button': DefineModule('TOGGLE', {
    path: [Categorys.General, 'General'],
    label: 'Hide Chat Button',
    hint: 'Hide the chat Send Button',
    defaultValue: false,
    effect: (): (() => void) => hideElement('#send-message-button'),
  }),
  'hide-channel-points': DefineModule('TOGGLE', {
    path: [Categorys.General, 'General'],
    label: 'Hide Channel Points',
    hint: 'Hide the Channels Points under the input',
    defaultValue: false,
    effect: (): (() => void) => hideElement('[data-testid="channel-points-button"]'),
  }),
  'hide-kicks-button': DefineModule('TOGGLE', {
    path: [Categorys.General, 'General'],
    label: 'Hide Kicks Button',
    hint: 'Hide the Kicks Button on the Top nav',
    defaultValue: false,
    effect: (): (() => void) => hideElement('[data-testid="kicks-top-nav"]'),
  }),
  'hide-gift-shop': DefineModule('TOGGLE', {
    path: [Categorys.General, 'General'],
    label: 'Hide Kicks gift shop',
    hint: 'Hide the Kicks gift shop under the input box',
    defaultValue: false,
    effect: (): (() => void) => hideElement('[data-testid="gift-shop-button"]'),
  }),
};
