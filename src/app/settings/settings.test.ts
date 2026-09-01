import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DefineModule, formatSliderValue } from '~/common/DefineModule';
import type { ModuleDefinition } from '~/common/DefineModule';
import type { ModerationController } from '~/composables/useModeration';
import type { ChatMessage } from '~/types/chat';
import { getTooltipPosition } from '~/common/tooltips';
import { getUpdateNoticeState, parseSeenUpdates } from '~/common/updateNotices';
import { normalizeCurrentUser } from '~/lib/user';
import { normalizeChannelSlug } from '~/common/channels';
import { parseSettingsBackup } from '~/db/moduleSettings';
import { applyModuleEffect } from '~/common/ModuleRunner';
import { normalizeChatFontSize } from '~/common/chatFontSize';
import { hexToHsv, hsvToHex, normalizeHexColor } from '~/common/color';
import { getSliderProgress, getSliderValueAtPosition, normalizeSliderValue } from '~/common/slider';
import { applyRootAppearance } from '~/store/rootAppearance';
import { SettingsSearchResults } from '~/app/settings/components/UI/SearchResults';
import { keepHighestQualityVariant } from '~/common/quality';
import {
  decideAdaptiveSpeed,
  formatAdaptiveSpeed,
  getReleasedPlaybackRate,
  initialAdaptiveSpeedState,
  normalizeAdaptiveSpeedMode,
} from '~/common/adaptiveSpeed';
import { Modules as KickModules } from '~/modules/kick/KickModules';
import { Modules as ChatCosmeticModules } from '~/modules/chat-cosmetics/chatCosmeticsModule';
import { Module as AutoMaxQuality } from '~/modules/auto-max-quality/autoMaxQualityModule';
import { Module as RememberStreamQuality } from '~/modules/auto-max-quality/rememberStreamQualityModule';
import {
  applyQualityPreference,
  getAvailableQualityHeight,
  isQualityPreferenceApplied,
  normalizeQualityPreference,
} from '~/modules/remember-stream-quality/rememberStreamQuality';
import { Module as AutoTheatreMode } from '~/modules/auto-theatre-mode/autoTheatreModeModule';
import { enterTheatreModeOnce, getInactiveTheatreButton } from '~/modules/auto-theatre-mode/autoTheatreMode';
import { Module as AutoLeaveRaids } from '~/modules/auto-leave-raids/autoLeaveRaidsModule';
import { findRaidRejectButton } from '~/modules/auto-leave-raids/autoLeaveRaids';
import { applyCompressorConfiguration } from '~/modules/audio-compressor/audioCompressor';
import { normalizeKickAccentColor } from '~/modules/kick-accent-color/kickAccentColor';
import { Modules as KickBackgroundColorModules } from '~/modules/change-kick-background-colors/changeKickBackgroundColorsModule';
import {
  applyKickBackgroundColor,
  applyKickSubUiColor,
  DefaultKickBackgroundColor,
  DefaultKickSubUiColor,
  normalizeKickBackgroundColor,
  normalizeKickSubUiColor,
} from '~/modules/change-kick-background-colors/changeKickBackgroundColors';
import { Module as ZenXAccentColor } from '~/modules/zenx-accent-color/zenxAccentColorModule';
import { normalizeZenXAccentColor } from '~/modules/zenx-accent-color/zenxAccentColor';
import { Module as LocalTime } from '~/modules/local-time/localTimeModule';
import { Module as VodResume } from '~/modules/vod-resume/vodResumeModule';
import { Module as CustomSeekTimes } from '~/modules/custom-seek-times/customSeekTimesModule';
import { getSeekDestination } from '~/modules/custom-seek-times/customSeekTimes';
import { Module as Latency } from '~/modules/latency/latencyModule';
import { formatLatency, getLatencyTone, LatencyUpdateInterval } from '~/modules/latency/latency';
import {
  formatVodProgress,
  formatVodResumeLabel,
  getVodIdFromUrl,
  getVodResumeTime,
  VodProgressMaxAge,
} from '~/common/vodProgress';
import { Module as ShowHiddenViewerCount } from '~/modules/show-hidden-viewer-count/showHiddenViewerCountModule';
import {
  formatSidebarViewerCount,
  formatThumbnailViewerCount,
  readViewerCount,
} from '~/modules/show-hidden-viewer-count/showHiddenViewerCount';
import { Module as DragToModerate } from '~/modules/drag-to-moderate/dragToModerateModule';
import { Module as ModerationLogger } from '~/modules/mod-logger/modLoggerModule';
import { getModLoggerButtonMount } from '~/modules/mod-logger/modLoggerDom';
import { Module as InlineAutoMod } from '~/modules/inline-auto-mod/inlineAutoModModule';
import { Module as KeywordModerationRules } from '~/modules/keyword-moderation/keywordModerationModule';
import { Module as ActionCommand } from '~/modules/custom-commands/commands/action/actionCommandModule';
import { Module as HighlightReplies } from '~/modules/highlight-users/modules/highlightRepliesModule';
import { Module as HighlightYourself } from '~/modules/highlight-users/modules/highlightYourselfModule';
import { Module as HighlightUsers } from '~/modules/highlight-users/modules/highlightUsersModule';
import { Module as MentionColor } from '~/modules/highlight-users/modules/mentionColorModule';
import { Module as ReplyColor } from '~/modules/highlight-users/modules/replyColorModule';
import {
  DefaultHighlightColor,
  DefaultHighlightUsersSettings,
  DefaultMentionColor,
  getMessageHighlight,
  parseHighlightUsersSettings,
} from '~/modules/highlight-users/highlightUsers';
import { applyKeywordRuleAction, createKeywordRule } from '~/modules/keyword-moderation/keywordModeration';
import { KeywordRuleForm } from '~/modules/keyword-moderation/components/KeywordRuleForm';
import { Modules as HiddenElementModules } from '~/modules/hideElements/hideElementsModule';
import { Module as ChatLeftSide } from '~/modules/chat-left-side/chatLeftSideModule';
import { moveChatToLeft } from '~/modules/chat-left-side/chatLeftSide';
import { AdaptiveSpeedController, readLiveDelay } from '~/modules/adaptive-speed/adaptiveSpeed';
import { Modules as VolumeOnMouseWheelModules } from '~/modules/volume-on-mouse-wheel/volumeOnMouseWheelModule';
import { getNextVolume } from '~/modules/volume-on-mouse-wheel/volumeOnMouseWheel';
import { getScreenshotFileName } from '~/common/screenshots';
import {
  findKeywordRuleMatch,
  getTrackpadDragDelta,
  getModerationLogCollections,
  getDragToModerateAction,
  normalizeKeywordText,
  validateKeywordRule,
} from '~/common/moderation';
import { getChatPerformanceSettings } from '~/store/chatPerformance';
import { getChatFeature } from '~/store/chatFeatures';
import { normalizeTimestampFormat } from '~/store/timestamps';
import { getLogColor, getLogPrefix } from '~/common/logger';
import type { KeywordModerationRule } from '~/types/moderation';
import {
  Categorys,
  createSettingsCategories,
  findSettingsLocation,
  getDefaultSelection,
  getModuleAnchorId,
  getSettingsSearchResults,
  getSubcategoryActivationLine,
  getSubcategoryAnchorId,
  getVisibleSubcategoryId,
  isPrimarySubcategory,
} from '~/app/settings/settings';

const modules: Record<string, ModuleDefinition> = {
  'test-chat': DefineModule('TOGGLE', {
    category: [Categorys.Chat, 'Chat'],
    label: 'Test Chat',
    description: 'Test module',
    defaultValue: true,
  }),
};

const categories = createSettingsCategories(modules);

test('finds settings modules by label, description, and category path', (): void => {
  const searchCategories = createSettingsCategories({
    'best-quality': DefineModule('TOGGLE', {
      category: [Categorys.Video, 'Player'],
      label: 'Always Use Best Quality',
      description: 'Selects the highest stream quality.',
      defaultValue: false,
    }),
    'chat-layout': DefineModule('TOGGLE', {
      category: [Categorys.Layout, 'Chat'],
      label: 'Compact Chat',
      description: 'Reduces spacing.',
      defaultValue: false,
    }),
  });

  assert.deepEqual(
    getSettingsSearchResults(searchCategories, 'quality').map((result) => result.module.id),
    ['best-quality'],
  );
  assert.equal(getSettingsSearchResults(searchCategories, 'player')[0]?.subcategoryName, 'Player');
  assert.equal(getSettingsSearchResults(searchCategories, 'spacing')[0]?.module.id, 'chat-layout');
  assert.deepEqual(getSettingsSearchResults(searchCategories, '   '), []);
  assert.equal(getModuleAnchorId('best-quality'), 'zenx-settings-module-best-quality');

  const result = getSettingsSearchResults(searchCategories, 'quality')[0];
  assert.ok(result);
  const markup = renderToStaticMarkup(
    createElement(SettingsSearchResults, { query: 'quality', results: [result], onSelect: () => undefined }),
  );
  assert.match(markup, /1 result for &quot;quality&quot;/u);
  assert.match(markup, /Video &gt; Player/u);
});

test('normalizes hex-only color values', (): void => {
  assert.equal(normalizeHexColor('#53fc18'), '#53FC18');
  assert.equal(normalizeHexColor('abc'), '#AABBCC');
  assert.equal(normalizeHexColor('rgba(83, 252, 24, 1)'), null);
  assert.equal(hsvToHex(hexToHsv('#53FC18')), '#53FC18');
});

test('snaps slider values without exceeding their range', (): void => {
  assert.equal(normalizeSliderValue(0.56, 0.5, 2.5, 0.1), 0.6);
  assert.equal(normalizeSliderValue(12, 0, 10, 1), 10);
  assert.equal(getSliderProgress(1.5, 0.5, 2.5), 0.5);
  assert.equal(getSliderValueAtPosition(75, 0, 100, 0, 10, 1), 8);
});

test('formats consistent colored logger prefixes', (): void => {
  assert.equal(getLogPrefix('info'), '[ZenX] [INFO]');
  assert.equal(getLogColor('warn'), '#FF5E00');
});

test('discovers fixes and new modules from the installed version and module registry', (): void => {
  const state = getUpdateNoticeState('1.1.0', ['existing-module', 'new-module'], {
    version: '1.0.0',
    moduleIds: ['existing-module'],
  });

  assert.equal(state.fixes, true);
  assert.deepEqual([...state.moduleIds], ['new-module']);
  assert.deepEqual(getUpdateNoticeState('1.1.0', ['existing-module'], null), {
    fixes: true,
    moduleIds: new Set(['existing-module']),
  });
  assert.deepEqual(parseSeenUpdates('{"version":"1.1.0","moduleIds":["existing-module"]}'), {
    version: '1.1.0',
    moduleIds: ['existing-module'],
  });
  assert.equal(parseSeenUpdates('{"version":1,"moduleIds":[]}'), null);
});

test('registers standalone modules in their declared settings categories', (): void => {
  const video = createSettingsCategories({ 'local-time': LocalTime }).find((item) => item.id === Categorys.Video);
  assert.equal(video?.subcategories[0]?.name, 'VODs');
  assert.equal(video?.subcategories[0]?.modules[0]?.id, 'local-time');

  const quality = createSettingsCategories({ 'auto-max-quality': AutoMaxQuality }).find(
    (item) => item.id === Categorys.Video,
  );
  assert.equal(quality?.subcategories[0]?.name, 'Stream Quality');
  assert.equal(quality?.subcategories[0]?.modules[0]?.id, 'auto-max-quality');

  const rememberedQuality = createSettingsCategories({
    'auto-max-quality': AutoMaxQuality,
    'remember-stream-quality': RememberStreamQuality,
  }).find((item) => item.id === Categorys.Video);
  assert.deepEqual(
    rememberedQuality?.subcategories[0]?.modules.map((module) => module.id),
    ['auto-max-quality', 'remember-stream-quality'],
  );
  assert.equal(RememberStreamQuality.disabledIf, undefined);

  const viewerCount = createSettingsCategories({ 'show-hidden-viewer-count': ShowHiddenViewerCount }).find(
    (item) => item.id === Categorys.Layout,
  );
  assert.equal(viewerCount?.subcategories[0]?.name, 'Sidebar');
  assert.equal(viewerCount?.subcategories[0]?.modules[0]?.id, 'show-hidden-viewer-count');
});

test('validates remembered native quality preferences', (): void => {
  assert.equal(normalizeQualityPreference(1080), 1080);
  assert.equal(normalizeQualityPreference(0), 0);
  assert.equal(normalizeQualityPreference(-1), null);
  assert.equal(normalizeQualityPreference(Number.NaN), null);
  assert.equal(normalizeQualityPreference('1080'), null);
});

test('applies remembered manual and automatic stream qualities', (): void => {
  const qualities = [{ height: 1080 }, { height: 720 }];
  let automatic = true;
  let currentQuality = qualities[1];
  const player = {
    getQualities: (): { height: number }[] => qualities,
    getQuality: (): { height: number } => currentQuality,
    isAutoQualityMode: (): boolean => automatic,
    setAutoQualityMode: (enabled: boolean): void => {
      automatic = enabled;
    },
    setQuality: (quality: { height: number }): void => {
      automatic = false;
      currentQuality = quality;
    },
  };

  assert.equal(applyQualityPreference(player, 1080), true);
  assert.equal(automatic, false);
  assert.equal(currentQuality.height, 1080);
  assert.equal(isQualityPreferenceApplied(player, 1080), true);
  assert.equal(applyQualityPreference(player, 0), true);
  assert.equal(automatic, true);
  assert.equal(applyQualityPreference(player, 1440), true);
  assert.equal(currentQuality.height, 1080);
  assert.equal(getAvailableQualityHeight([1080, 720, 480], 936), 720);
  assert.equal(getAvailableQualityHeight([1080, 720], 480), 720);
  assert.equal(getAvailableQualityHeight([], 1080), null);
});

test('registers VOD controls separately from general video modules', (): void => {
  const video = createSettingsCategories({
    'vod-resume': VodResume,
    'custom-seek-times': CustomSeekTimes,
    'local-time': LocalTime,
  }).find((item) => item.id === Categorys.Video);

  assert.deepEqual(
    video?.subcategories[0]?.modules.map((module) => module.id),
    ['vod-resume', 'custom-seek-times', 'local-time'],
  );
  assert.equal(VodResume.defaultValue, false);
  assert.equal(CustomSeekTimes.defaultValue, 10);
});

test('formats and validates saved VOD progress', (): void => {
  const now = Date.now();
  const progress = { videoId: 'video-one', seconds: 3_725, duration: 7_200, updatedAt: now };

  assert.equal(getVodIdFromUrl('https://kick.com/apex/videos/video-one'), 'video-one');
  assert.equal(getVodIdFromUrl('https://kick.com/apex'), null);
  assert.equal(formatVodProgress(progress.seconds), '01:02:05');
  assert.equal(formatVodResumeLabel(progress.seconds), 'Resume 01:02:05');
  assert.equal(getVodResumeTime(progress, progress.duration, now), progress.seconds);
  assert.equal(getVodResumeTime({ ...progress, updatedAt: now - VodProgressMaxAge - 1 }, progress.duration, now), null);
  assert.equal(getVodResumeTime({ ...progress, seconds: progress.duration - 5 }, progress.duration, now), null);
  assert.equal(getSeekDestination(20, 100, -30), 0);
  assert.equal(getSeekDestination(90, 100, 30), 100);
});

test('registers live latency display options under Video', (): void => {
  assert.deepEqual(Latency.category, [Categorys.Video, 'Player']);
  assert.equal(Latency.defaultValue, 'disabled');
  assert.deepEqual(Latency.control === 'SELECT' ? Latency.options.map((option) => option.value) : [], [
    'disabled',
    'player',
    'chat',
  ]);
  assert.equal(formatLatency(0.754), '0.75s');
  assert.equal(getLatencyTone(2.99), 'good');
  assert.equal(getLatencyTone(3), 'bad');
  assert.equal(LatencyUpdateInterval, 1_000);
});

test('registers volume scrolling under Video and clamps wheel changes', (): void => {
  const volumeOnMouseWheel = VolumeOnMouseWheelModules['volume-on-mouse-wheel'];
  const volumeStep = VolumeOnMouseWheelModules['volume-on-mouse-wheel-step'];

  assert.deepEqual(volumeOnMouseWheel.category, [Categorys.Video, 'Player']);
  assert.equal(volumeOnMouseWheel.defaultValue, false);
  assert.equal(volumeStep.defaultValue, 5);
  assert.deepEqual(volumeStep.disabledIf, { setting: 'volume-on-mouse-wheel', equals: false });
  assert.equal(getNextVolume(0.5, -100), 0.52);
  assert.equal(getNextVolume(0.5, 100), 0.48);
  assert.equal(getNextVolume(1, -100), 1);
  assert.equal(getNextVolume(0, 100), 0);
  assert.equal(getNextVolume(0.5, -100, 0.05), 0.55);
});

test('creates safe screenshot filenames', (): void => {
  assert.equal(
    getScreenshotFileName('/apex-tame', new Date('2026-08-24T12:30:45.000Z')),
    'apex-tame-2026-08-24T12-30-45-000Z.png',
  );
});

test('registers optional Kick clip previews under Chat', (): void => {
  const ClipPreviews = KickModules['clip-previews'];
  assert.ok(ClipPreviews);
  assert.deepEqual(ClipPreviews.category, [Categorys.Chat, 'Experience']);
  assert.equal(ClipPreviews.defaultValue, false);
  applyModuleEffect(ClipPreviews, true);
  assert.equal(getChatFeature('clipPreviews'), true);
  applyModuleEffect(ClipPreviews, false);
  assert.equal(getChatFeature('clipPreviews'), false);
});

test('registers typed emote images under Chat', (): void => {
  const typedEmotes = KickModules['typed-emote-images'];
  assert.ok(typedEmotes);
  assert.deepEqual(typedEmotes.category, [Categorys.Chat, 'Emotes']);
  assert.equal(typedEmotes.defaultValue, false);
});

test('reads hidden live viewer counts from Kick channel responses', (): void => {
  assert.equal(readViewerCount({ livestream: { viewer_count: 580 } }), 580);
  assert.equal(readViewerCount({ livestream: null }), null);
  assert.equal(readViewerCount({ livestream: { viewer_count: null } }), null);
  assert.equal(readViewerCount({ livestream: { viewer_count: -1 } }), null);
  assert.equal(formatSidebarViewerCount(371), '371');
  assert.match(formatSidebarViewerCount(10_000), /^10K$/iu);
  assert.equal(formatThumbnailViewerCount(371), '371 watching');
});

test('places moderation modules under the Chat moderation subcategory', (): void => {
  const chat = createSettingsCategories({
    'moderation-events': KickModules['moderation-events'],
    'ignore-clear-chat': KickModules['ignore-clear-chat'],
    'drag-to-moderate': DragToModerate,
    'mod-logger': ModerationLogger,
    'keyword-moderation-rules': KeywordModerationRules,
    'action-command': ActionCommand,
    'inline-auto-mod': InlineAutoMod,
  }).find((category) => category.id === Categorys.Chat);

  assert.equal(chat?.subcategories[0]?.name, 'Moderation');
  assert.equal(chat?.subcategories[0]?.modules[0]?.id, 'moderation-events');
  assert.equal(chat?.subcategories[0]?.modules[1]?.id, 'ignore-clear-chat');
  assert.equal(chat?.subcategories[0]?.modules[2]?.id, 'drag-to-moderate');
  assert.equal(chat?.subcategories[0]?.modules[3]?.id, 'mod-logger');
  assert.equal(chat?.subcategories[0]?.modules[4]?.id, 'action-command');
  assert.equal(chat?.subcategories[0]?.modules[5]?.id, 'inline-auto-mod');
  assert.equal(chat?.subcategories[0]?.modules[6]?.id, 'keyword-moderation-rules');
  assert.equal(DragToModerate.label, 'Drag to Moderate');
  assert.equal(ModerationLogger.label, 'Moderation Logger');
  assert.equal(KickModules['moderation-events']?.defaultValue, false);
  assert.equal(KickModules['ignore-clear-chat']?.defaultValue, false);
  assert.equal(ActionCommand.defaultValue, false);
  assert.equal(
    ActionCommand.description,
    'Moderates every user whose message matches a pattern using /action. Use carefully.',
  );
  assert.equal(InlineAutoMod.defaultValue, false);
  assert.equal(InlineAutoMod.description, 'Shows AutoMod details on deleted messages.');
});

test('renders keyword moderation rules as independent editor cards', (): void => {
  const rule = { ...createKeywordRule('current-channel'), phrase: 'free viewers' };
  const updateRule = <Key extends keyof KeywordModerationRule>(key: Key, value: KeywordModerationRule[Key]): void => {
    void key;
    void value;
  };
  const markup = renderToStaticMarkup(
    createElement(KeywordRuleForm, {
      draft: rule,
      status: '',
      onDelete: (): void => undefined,
      onSave: (): void => undefined,
      onUpdate: updateRule,
    }),
  );

  assert.match(markup, /zenx-keyword-form zenx-editor-panel/u);
  assert.match(markup, /free viewers/u);
  assert.match(markup, /Blocked phrase or pattern/u);
  assert.doesNotMatch(markup, /zenx-keyword-rule-main/u);
});

test('keeps clear-chat events optional through the chat feature flag', (): void => {
  const IgnoreClearChat = KickModules['ignore-clear-chat'];
  assert.ok(IgnoreClearChat);
  assert.equal(getChatFeature('ignoreClearChat'), false);
  applyModuleEffect(IgnoreClearChat, true);
  assert.equal(getChatFeature('ignoreClearChat'), true);
  applyModuleEffect(IgnoreClearChat, false);
  assert.equal(getChatFeature('ignoreClearChat'), false);
});

test('enables inline AutoMod visibility through its module effect', (): void => {
  assert.equal(getChatFeature('inlineAutoMod'), false);
  applyModuleEffect(InlineAutoMod, true);
  assert.equal(getChatFeature('inlineAutoMod'), true);
  applyModuleEffect(InlineAutoMod, false);
  assert.equal(getChatFeature('inlineAutoMod'), false);
});

test('places Highlight Users under the Chat Highlights subcategory', (): void => {
  const chat = createSettingsCategories({
    'highlight-replies': HighlightReplies,
    'highlight-yourself': HighlightYourself,
    'mention-color': MentionColor,
    'reply-color': ReplyColor,
    'highlight-users': HighlightUsers,
  }).find((category) => category.id === Categorys.Chat);

  assert.equal(chat?.subcategories[0]?.name, 'Highlights');
  assert.deepEqual(
    chat?.subcategories[0]?.modules.map((module) => module.id),
    ['highlight-users', 'highlight-replies', 'highlight-yourself', 'mention-color', 'reply-color'],
  );
  assert.equal(HighlightYourself.defaultValue, false);
  assert.equal(HighlightYourself.label, 'Highlight Yourself');
  assert.deepEqual(DefaultHighlightUsersSettings.users, []);
  assert.notEqual(DefaultHighlightColor, DefaultMentionColor);
  assert.notEqual(DefaultHighlightColor, '#FF3131');
  assert.equal(DefaultHighlightUsersSettings.replyColor, null);
  assert.equal(DefaultHighlightUsersSettings.highlightSelf, false);
  assert.equal(MentionColor.control, 'COLOR');
  assert.equal(MentionColor.defaultValue, DefaultMentionColor);
  assert.equal(ReplyColor.control, 'COLOR');
  assert.equal(ReplyColor.defaultValue, '#FF3131');
});

test('matches highlighted users, replies, and username mentions', (): void => {
  const settings = parseHighlightUsersSettings(
    JSON.stringify({
      version: 3,
      users: [
        { username: '@Viewer', color: '#ff3131' },
        { username: 'AnotherUser', color: '#4da3ff' },
      ],
      mentionColor: '#00ff00',
      replyColor: '#0000ff',
      highlightReplies: true,
    }),
  );
  const message: ChatMessage = {
    id: 'highlight',
    content: 'hello Apex_Tame',
    createdAt: '2026-08-11T12:00:00Z',
    sender: { id: 10, username: 'Viewer', slug: 'viewer', identity: { color: '#fff', badges: [] } },
    reply: null,
  };

  assert.deepEqual(settings?.users, [
    { username: 'viewer', color: '#ff3131' },
    { username: 'anotheruser', color: '#4da3ff' },
  ]);
  assert.deepEqual(getMessageHighlight(message, settings, null), {
    color: '#ff3131',
    label: 'Viewer Sent a Message',
  });
  assert.deepEqual(getMessageHighlight(message, settings, 'Apex_Tame'), {
    color: '#00ff00',
    label: 'Mentioned You',
  });
  assert.equal(getMessageHighlight(message, settings, 'Viewer'), null);
  assert.deepEqual(getMessageHighlight(message, { ...settings!, highlightSelf: true }, 'Viewer'), {
    color: '#ff3131',
    label: 'Viewer Sent a Message',
  });
  assert.deepEqual(
    getMessageHighlight(
      { ...message, content: 'hello', reply: { username: 'Apex_Tame', content: 'test' } },
      settings,
      'apex_tame',
    ),
    { color: '#0000ff', label: 'Replying To You' },
  );
});

test('migrates older Highlight Users settings to the new distinct defaults', (): void => {
  const settings = parseHighlightUsersSettings(
    JSON.stringify({ usernames: ['viewer'], color: '#123456', highlightReplies: true }),
  );

  assert.deepEqual(settings?.users, [{ username: 'viewer', color: '#123456' }]);
  assert.equal(settings?.mentionColor, '#FFD02F');
  assert.equal(settings?.replyColor, null);
  assert.equal(
    getMessageHighlight(
      {
        id: 'reply',
        content: 'hello',
        createdAt: '2026-08-11T12:00:00Z',
        sender: { id: 10, username: 'viewer', slug: 'viewer', identity: { color: '#fff', badges: [] } },
        reply: { username: 'Apex_Tame', content: 'test' },
      },
      settings,
      'Apex_Tame',
      '#abcdef',
    )?.color,
    '#ABCDEF',
  );
});

test('places the ZenX accent color under Appearance Colors', (): void => {
  const appearance = createSettingsCategories({ 'zenx-accent-color': ZenXAccentColor }).find(
    (category) => category.id === Categorys.Appearance,
  );

  assert.equal(appearance?.subcategories[0]?.name, 'Colors');
  assert.equal(appearance?.subcategories[0]?.modules[0]?.id, 'zenx-accent-color');
  assert.equal(normalizeZenXAccentColor('#a1b2c3'), '#A1B2C3');
  assert.equal(normalizeZenXAccentColor('invalid'), '#FF3131');
});

test('registers separate Kick page and sub UI background colors', (): void => {
  const appearance = createSettingsCategories(KickBackgroundColorModules).find(
    (category) => category.id === Categorys.Appearance,
  );

  assert.deepEqual(
    appearance?.subcategories[0]?.modules.map((module) => module.id),
    ['kick-background-color', 'kick-sub-ui-color'],
  );
  assert.equal(KickBackgroundColorModules['kick-background-color']?.defaultValue, DefaultKickBackgroundColor);
  assert.equal(KickBackgroundColorModules['kick-sub-ui-color']?.defaultValue, DefaultKickSubUiColor);
  assert.equal(normalizeKickBackgroundColor('#abc'), '#AABBCC');
  assert.equal(normalizeKickBackgroundColor('invalid'), DefaultKickBackgroundColor);
  assert.equal(normalizeKickSubUiColor('#123456'), '#123456');
  assert.equal(normalizeKickSubUiColor(null), DefaultKickSubUiColor);
});

test('keeps Kick page and sub UI surface variables separate', (): void => {
  interface FakeStyleElement {
    isConnected: boolean;
    textContent: string;
    remove: () => void;
  }

  const styles: FakeStyleElement[] = [];
  const pageDocument = {
    createElement: (): FakeStyleElement => {
      const style = {
        isConnected: false,
        textContent: '',
        remove: (): void => {
          style.isConnected = false;
        },
      };
      styles.push(style);
      return style;
    },
    head: {
      append: (style: FakeStyleElement): void => {
        style.isConnected = true;
      },
    },
  } as unknown as Document;

  const removeBackground = applyKickBackgroundColor(pageDocument, '#112233');
  const removeSubUi = applyKickSubUiColor(pageDocument, '#445566');

  assert.match(styles[0]?.textContent ?? '', /--edge-color-surface-bg-lowest:#112233!important/u);
  assert.doesNotMatch(styles[0]?.textContent ?? '', /surface-bg-highest/u);
  assert.match(styles[1]?.textContent ?? '', /--edge-color-surface-bg-default:#445566!important/u);
  assert.match(styles[1]?.textContent ?? '', /--edge-color-surface-bg-highest:#445566!important/u);
  assert.doesNotMatch(styles[1]?.textContent ?? '', /surface-bg-lowest/u);
  assert.doesNotMatch(styles[1]?.textContent ?? '', /\[role=/u);

  removeBackground();
  removeSubUi();
  assert.equal(
    styles.every((style) => !style.isConnected),
    true,
  );
});

test('routes matched keyword rules through permission-aware moderation actions', (): void => {
  const calls: string[] = [];
  const message: ChatMessage = {
    id: 'message',
    content: 'blocked phrase',
    createdAt: '2026-08-11T12:00:00Z',
    sender: { id: 10, username: 'Viewer', slug: 'viewer', identity: { color: '#fff', badges: [] } },
    reply: null,
  };
  const moderation: ModerationController = {
    access: { canModerate: true, broadcaster: true, userId: 1 },
    canModerate: (): boolean => true,
    isBusy: (): boolean => false,
    ban: (): void => {
      calls.push('ban');
    },
    delete: (): void => {
      calls.push('delete');
    },
    pin: (): void => {
      calls.push('pin');
    },
    timeout: (_message: ChatMessage, minutes = 10): void => {
      calls.push(`timeout:${minutes}`);
    },
    unban: (): void => {
      calls.push('unban');
    },
  };

  assert.equal(
    applyKeywordRuleAction(
      moderation,
      message,
      {
        ruleId: 'delete',
        label: 'Phrase matched',
        action: 'delete',
        timeoutMinutes: 10,
        channelSlugs: [],
        crossChannelAction: false,
      },
      'apex',
    ),
    'applied',
  );
  assert.equal(
    applyKeywordRuleAction(
      moderation,
      message,
      {
        ruleId: 'timeout',
        label: 'Phrase matched',
        action: 'timeout',
        timeoutMinutes: 30,
        channelSlugs: [],
        crossChannelAction: false,
      },
      'apex',
    ),
    'applied',
  );
  assert.equal(
    applyKeywordRuleAction(
      moderation,
      message,
      {
        ruleId: 'ban',
        label: 'Phrase matched',
        action: 'ban',
        timeoutMinutes: 10,
        channelSlugs: [],
        crossChannelAction: false,
      },
      'apex',
    ),
    'applied',
  );
  assert.deepEqual(calls, ['delete', 'timeout:30', 'ban']);
});

test('maps drag distance to safe moderation actions and timeout durations', (): void => {
  assert.deepEqual(getDragToModerateAction(0), { kind: 'none', label: '' });
  assert.deepEqual(getDragToModerateAction(16), { kind: 'delete', label: 'Delete' });
  assert.deepEqual(getDragToModerateAction(52), { kind: 'timeout', label: '1m', minutes: 1 });
  assert.deepEqual(getDragToModerateAction(200), { kind: 'timeout', label: '12h', minutes: 720 });
  assert.deepEqual(getDragToModerateAction(235), { kind: 'timeout', label: '24h', minutes: 1_440 });
  assert.deepEqual(getDragToModerateAction(275), { kind: 'ban', label: 'Ban' });
  assert.deepEqual(getDragToModerateAction(275, true), { kind: 'unban', label: 'Unban' });
});

test('maps shifted trackpad swipes to moderation drag distance', (): void => {
  assert.equal(getTrackpadDragDelta(24, 3), -24);
  assert.equal(getTrackpadDragDelta(0, 24), 24);
  assert.equal(getTrackpadDragDelta(0, 0), 0);
});

test('collects moderation logger entries from the current chat feed', (): void => {
  const message = {
    kind: 'message' as const,
    id: 'deleted-message',
    message: {
      id: 'deleted-message',
      content: 'removed text',
      createdAt: '2026-08-10T16:00:00Z',
      sender: { id: 20, username: 'Viewer', slug: 'viewer', identity: { color: '#fff', badges: [] } },
      reply: null,
      moderationState: 'deleted' as const,
    },
  };
  const timeout = {
    kind: 'event' as const,
    id: 'timeout-viewer',
    event: { kind: 'timeout' as const, id: 'timeout-viewer', username: 'Viewer', moderator: 'Mod', duration: 600 },
  };
  const ban = {
    kind: 'event' as const,
    id: 'ban-viewer',
    event: { kind: 'ban' as const, id: 'ban-viewer', username: 'Viewer', moderator: 'Mod' },
  };

  assert.deepEqual(getModerationLogCollections([message, timeout, ban]), {
    deleted: [
      {
        id: 'deleted-message',
        username: 'Viewer',
        detail: 'removed text',
        createdAt: '2026-08-10T16:00:00Z',
      },
    ],
    timeouts: [{ id: 'timeout-viewer', username: 'Viewer', detail: 'Timed out for 10m by Mod' }],
    bans: [{ id: 'ban-viewer', username: 'Viewer', detail: 'Permanently banned by Mod' }],
  });
});

test('mounts the moderation logger directly before the Kick send button', (): void => {
  const mount = { className: '', parentElement: null, nextElementSibling: null } as unknown as HTMLElement;
  const actions = {
    querySelector: (selector: string): HTMLElement | null => {
      assert.equal(selector, ':scope > .zenx-mod-logs-button-container');
      return null;
    },
    insertBefore: (element: HTMLElement, before: HTMLElement): void => {
      assert.equal(element, mount);
      assert.equal(before, sendButton);
    },
  } as unknown as HTMLElement;
  const sendButton = { parentElement: actions } as unknown as HTMLElement;
  const pageDocument = {
    querySelector: (selector: string): HTMLElement | null => {
      assert.equal(selector, '#chat-input-wrapper #send-message-button');
      return sendButton;
    },
    createElement: (tagName: string): HTMLElement => {
      assert.equal(tagName, 'span');
      return mount;
    },
  } as unknown as Document;

  assert.equal(getModLoggerButtonMount(pageDocument), mount);
  assert.equal(mount.className, 'zenx-mod-logs-button-container');
});

test('matches safe keyword moderation rules with normalized links and channel scopes', (): void => {
  const sharedRule = {
    id: 'shared-rule',
    phrase: 'https://www.discord.gg/ViewBotFarm/',
    matchMode: 'contains' as const,
    action: 'ban' as const,
    timeoutMinutes: 10,
    scope: 'shared' as const,
    channelSlug: 'channel-open-when-created',
    enabled: true,
    note: 'Known scam link',
  };
  const channelRule = {
    ...sharedRule,
    id: 'channel-rule',
    phrase: '^free\\s+followers$',
    matchMode: 'pattern' as const,
    action: 'timeout' as const,
    scope: 'channel' as const,
    channelSlug: 'apex-tame',
    note: '',
  };

  assert.equal(normalizeKeywordText('HTTPS://WWW.Example.com/'), 'example.com');
  assert.equal(
    findKeywordRuleMatch([{ ...sharedRule, action: 'delete' }], 'visit discord.gg/viewbotfarm now', 'another-channel'),
    null,
  );
  assert.deepEqual(findKeywordRuleMatch([sharedRule], 'visit discord.gg/viewbotfarm now', 'another-channel'), {
    ruleId: 'shared-rule',
    label: 'Known scam link',
    action: 'ban',
    timeoutMinutes: 10,
    channelSlugs: [],
    crossChannelAction: true,
  });
  assert.equal(findKeywordRuleMatch([channelRule], 'FREE followers', 'another-channel'), null);
  assert.equal(findKeywordRuleMatch([channelRule], 'FREE followers', 'APEX-TAME')?.action, 'timeout');
  assert.equal(
    findKeywordRuleMatch(
      [{ ...channelRule, channelSlug: 'apex-tame, second-channel' }],
      'FREE followers',
      'second-channel',
    )?.action,
    'timeout',
  );

  const channelBan = findKeywordRuleMatch(
    [{ ...sharedRule, scope: 'channel', channelSlug: 'apex-tame' }],
    'discord.gg/viewbotfarm',
    'apex-tame',
  );
  assert.equal(channelBan?.crossChannelAction, false);

  const sharedTimeout = findKeywordRuleMatch(
    [{ ...sharedRule, id: 'shared-timeout', action: 'timeout' }],
    'discord.gg/viewbotfarm',
    'another-channel',
  );
  assert.equal(sharedTimeout?.action, 'timeout');
  assert.equal(sharedTimeout?.crossChannelAction, true);
});

test('rejects empty, short, invalid, and overly broad keyword rules', (): void => {
  const rule = {
    id: 'rule',
    phrase: '',
    matchMode: 'contains' as const,
    action: 'delete' as const,
    timeoutMinutes: 10,
    scope: 'channel' as const,
    channelSlug: 'apex-tame',
    enabled: true,
    note: '',
  };

  assert.match(validateKeywordRule(rule) ?? '', /Enter a phrase/u);
  assert.match(validateKeywordRule({ ...rule, phrase: 'a' }) ?? '', /three characters/u);
  assert.match(validateKeywordRule({ ...rule, phrase: '[', matchMode: 'pattern' }) ?? '', /valid advanced/u);
  assert.match(validateKeywordRule({ ...rule, phrase: '.*', matchMode: 'pattern' }) ?? '', /empty messages/u);
  assert.equal(validateKeywordRule({ ...rule, phrase: 'blocked phrase' }), null);
});

test('keeps only the highest stream quality in an IVS master playlist', (): void => {
  const playlist = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=640x360,FRAME-RATE=30
360p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720,FRAME-RATE=60
720p60.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080,FRAME-RATE=60
1080p60.m3u8
`;
  const result = keepHighestQualityVariant(playlist);

  assert.match(result, /1080p60\.m3u8/u);
  assert.doesNotMatch(result, /360p\.m3u8/u);
  assert.doesNotMatch(result, /720p60\.m3u8/u);
});

test('applies every audio compressor setting to the Web Audio graph', (): void => {
  const compressor = {
    threshold: { value: 0 },
    knee: { value: 0 },
    ratio: { value: 0 },
    attack: { value: 0 },
    release: { value: 0 },
  } as unknown as Pick<DynamicsCompressorNode, 'threshold' | 'knee' | 'ratio' | 'attack' | 'release'>;
  const gain = { gain: { value: 0 } } as unknown as Pick<GainNode, 'gain'>;

  applyCompressorConfiguration(compressor, gain, {
    gain: 1.5,
    threshold: -45,
    knee: 30,
    ratio: 10,
    attack: 0.05,
    release: 0.4,
  });

  assert.equal(gain.gain.value, 1.5);
  assert.equal(compressor.threshold.value, -45);
  assert.equal(compressor.knee.value, 30);
  assert.equal(compressor.ratio.value, 10);
  assert.equal(compressor.attack.value, 0.05);
  assert.equal(compressor.release.value, 0.4);
});

test('normalizes adaptive speed modes and waits before catching up', (): void => {
  assert.equal(normalizeAdaptiveSpeedMode('1.5x'), '1.5');
  assert.equal(normalizeAdaptiveSpeedMode('invalid'), 'adaptive');
  assert.equal(formatAdaptiveSpeed('0.75'), '0.75×');

  const waiting = decideAdaptiveSpeed(1, initialAdaptiveSpeedState);
  assert.deepEqual(waiting, {
    state: { delayedSamples: 1 },
    playbackRate: 1,
  });

  const catchingUp = decideAdaptiveSpeed(1, waiting.state);
  assert.equal(catchingUp.playbackRate, 1.04);
  assert.equal(decideAdaptiveSpeed(3, catchingUp.state).playbackRate, 1.1);
  assert.equal(decideAdaptiveSpeed(2, catchingUp.state).playbackRate, 1.07);
});

test('adaptive speed catches down to 0.6 seconds and protects the live buffer', (): void => {
  const catchingUp = { delayedSamples: 2 };

  assert.ok(decideAdaptiveSpeed(0.61, catchingUp).playbackRate > 1);
  assert.deepEqual(decideAdaptiveSpeed(0.6, catchingUp), {
    state: initialAdaptiveSpeedState,
    playbackRate: 1,
  });
  assert.deepEqual(decideAdaptiveSpeed(0.99, initialAdaptiveSpeedState), {
    state: initialAdaptiveSpeedState,
    playbackRate: 1,
  });
  assert.deepEqual(decideAdaptiveSpeed(0.3, catchingUp), {
    state: initialAdaptiveSpeedState,
    playbackRate: 0.95,
  });
});

test('adaptive speed keeps catching up while latency remains above one second', (): void => {
  let decision = decideAdaptiveSpeed(2.2, initialAdaptiveSpeedState);

  for (let sample = 0; sample < 20; sample += 1) {
    decision = decideAdaptiveSpeed(2.2, decision.state);
  }

  assert.ok(decision.playbackRate > 1);
});

test('adaptive speed heartbeat survives background player replacements', (): void => {
  class FakeVideoElement extends EventTarget {
    buffered: TimeRanges;
    clientHeight = 720;
    clientWidth = 1280;
    currentTime = 10;
    isConnected = true;
    paused = false;
    playbackRate = 1;

    constructor(delay: number) {
      super();
      this.buffered = {
        length: 1,
        start: (): number => 0,
        end: (): number => this.currentTime + delay,
      };
    }
  }

  let currentVideo = new FakeVideoElement(2.2);
  const heartbeats: Array<() => void> = [];
  const pageDocument = Object.assign(new EventTarget(), {
    querySelector: (): FakeVideoElement => currentVideo,
    querySelectorAll: (): FakeVideoElement[] => [currentVideo],
  }) as unknown as Document;
  const pageWindow = Object.assign(new EventTarget(), {
    HTMLVideoElement: FakeVideoElement,
    location: { pathname: '/xqc', search: '' },
    setInterval: (callback: () => void): number => {
      heartbeats.push(callback);
      return 1;
    },
    clearInterval: (): void => {
      heartbeats.length = 0;
    },
  }) as unknown as Window;
  const controller = new AdaptiveSpeedController();
  const stop = controller.start(pageDocument, pageWindow);

  assert.equal(currentVideo.playbackRate, 1);
  heartbeats[0]?.();
  assert.ok(currentVideo.playbackRate > 1);

  const previousVideo = currentVideo;
  previousVideo.isConnected = false;
  currentVideo = new FakeVideoElement(2.2);
  heartbeats[0]?.();
  heartbeats[0]?.();

  assert.equal(previousVideo.playbackRate, 1);
  assert.ok(currentVideo.playbackRate > 1);

  stop();
  assert.equal(currentVideo.playbackRate, 1);
  assert.equal(heartbeats.length, 0);
});

test('adaptive speed leaves VOD playback rates alone after releasing control', (): void => {
  assert.equal(getReleasedPlaybackRate(false), null);
  assert.equal(getReleasedPlaybackRate(true), 1);
});

test('uses playable buffer instead of Kick live seekable sentinel values', (): void => {
  const createRange = (start: number, end: number): TimeRanges =>
    ({
      length: 1,
      start: (): number => start,
      end: (): number => end,
    }) as TimeRanges;
  const video = {
    buffered: createRange(250, 283),
    currentTime: 281.8,
    seekable: createRange(0, 1_073_741_824),
  } as HTMLVideoElement;

  assert.ok(Math.abs(readLiveDelay(video) - 1.2) < 0.001);
  video.currentTime = 240;
  assert.equal(readLiveDelay(video), 43);
});

test('normalizes Kick accent colors', (): void => {
  assert.equal(normalizeKickAccentColor('#a1b2c3'), '#A1B2C3');
  assert.equal(normalizeKickAccentColor('invalid'), '#53FC18');
});

test('groups Kick chat settings by user intent', (): void => {
  const alternateCategories = createSettingsCategories(KickModules);
  const chat = alternateCategories.find((category) => category.id === Categorys.Chat);
  const alternateBackgroundColor = KickModules['alternate-background-color'];

  assert.ok(alternateBackgroundColor);
  assert.deepEqual(
    chat?.subcategories.map((subcategory) => subcategory.name),
    ['Experience', 'Appearance', 'Emotes', 'Moderation', 'Performance'],
  );
  assert.deepEqual(
    chat?.subcategories[0]?.modules.map((module) => module.id),
    ['clip-previews'],
  );
  assert.deepEqual(
    chat?.subcategories[1]?.modules.map((module) => module.id),
    [
      'alternate-backgrounds',
      'alternate-background-color',
      'custom-chat-font-size',
      'timestamp-format',
      'badge-display',
    ],
  );
  assert.deepEqual(
    chat?.subcategories[2]?.modules.map((module) => module.id),
    ['emote-size', 'emote-spacing', 'emote-suggestions', 'typed-emote-images', 'emote-tooltips'],
  );
  assert.equal(alternateBackgroundColor.defaultValue, '#0F0F0F');

  const customFontSize = KickModules['custom-chat-font-size'];
  assert.equal(customFontSize?.control, 'TEXT');
  assert.equal(customFontSize?.defaultValue, '');

  const emoteSize = KickModules['emote-size'];
  const emoteSpacing = KickModules['emote-spacing'];
  const timestampFormat = KickModules['timestamp-format'];
  assert.equal(emoteSize?.label, 'Emote Size');
  assert.equal(emoteSize?.control === 'SLIDER' ? formatSliderValue(emoteSize.options, 1) : undefined, '1.0×');
  assert.equal(emoteSpacing?.control === 'SLIDER' ? formatSliderValue(emoteSpacing.options, 2) : undefined, '2px');
  assert.deepEqual(timestampFormat?.control === 'SELECT' ? timestampFormat.options.map((option) => option.value) : [], [
    'system',
    '12-hour',
    '24-hour',
  ]);
});

test('registers optional 7TV cosmetics under Chat Cosmetics', (): void => {
  const categories = createSettingsCategories(ChatCosmeticModules);
  const chat = categories.find((category) => category.id === Categorys.Chat);

  assert.deepEqual(
    chat?.subcategories.map((subcategory) => subcategory.name),
    ['Cosmetics'],
  );
  assert.deepEqual(
    chat?.subcategories[0]?.modules.map((module) => module.id),
    ['seven-tv-badges', 'username-paints'],
  );
  assert.equal(ChatCosmeticModules['seven-tv-badges']?.defaultValue, true);
  assert.equal(ChatCosmeticModules['username-paints']?.defaultValue, true);

  applyModuleEffect(ChatCosmeticModules['seven-tv-badges'], true);
  applyModuleEffect(ChatCosmeticModules['username-paints'], true);
  assert.equal(getChatFeature('sevenTvBadges'), true);
  assert.equal(getChatFeature('sevenTvUsernamePaints'), true);

  applyModuleEffect(ChatCosmeticModules['seven-tv-badges'], false);
  applyModuleEffect(ChatCosmeticModules['username-paints'], false);
  assert.equal(getChatFeature('sevenTvBadges'), false);
  assert.equal(getChatFeature('sevenTvUsernamePaints'), false);
});

test('normalizes custom chat font sizes without overriding an empty Kick value', (): void => {
  assert.equal(normalizeChatFontSize('18'), '18px');
  assert.equal(normalizeChatFontSize(' 18 '), '18px');
  assert.equal(normalizeChatFontSize('18px'), null);
  assert.equal(normalizeChatFontSize('110%'), null);
  assert.equal(normalizeChatFontSize(''), null);
  assert.equal(normalizeChatFontSize('large'), null);
});

test('normalizes the persisted chat timestamp format', (): void => {
  assert.equal(normalizeTimestampFormat('24-hour'), '24-hour');
  assert.equal(normalizeTimestampFormat('12-hour'), '12-hour');
  assert.equal(normalizeTimestampFormat('invalid'), 'system');
});

test('uses user-facing chat performance controls', (): void => {
  const catchUp = KickModules['chat-catch-up'];
  const messageDelay = KickModules['new-message-delay'];
  const historySize = KickModules['chat-history-size'];

  assert.ok(catchUp);
  assert.ok(messageDelay);
  assert.ok(historySize);
  assert.equal(catchUp.label, 'Smooth Chat Catch-up');
  assert.equal(messageDelay.label, 'New Message Delay');
  assert.equal(historySize.label, 'Chat History Size');
  assert.deepEqual(catchUp.category, [Categorys.Chat, 'Performance']);
  assert.equal(catchUp.control, 'SLIDER');

  const catchUpCleanup = applyModuleEffect(catchUp, 350);
  const messageDelayCleanup = applyModuleEffect(messageDelay, 75);
  const historySizeCleanup = applyModuleEffect(historySize, 300);
  assert.equal(getChatPerformanceSettings().catchUpDuration, 350);
  assert.equal(getChatPerformanceSettings().messageDelay, 75);
  assert.equal(getChatPerformanceSettings().historyLimit, 300);
  historySizeCleanup?.();
  messageDelayCleanup?.();
  catchUpCleanup?.();
  assert.equal(getChatPerformanceSettings().catchUpDuration, 0);
  assert.equal(getChatPerformanceSettings().messageDelay, 250);
  assert.equal(getChatPerformanceSettings().historyLimit, 150);
});

test('applies alternate backgrounds from the current toggle value', (): void => {
  const module = KickModules['alternate-backgrounds'];
  const classes = new Set<string>();
  const documentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const classList = {
    add: (name: string): void => {
      classes.add(name);
    },
    contains: (name: string): boolean => classes.has(name),
    toggle: (name: string, enabled: boolean): boolean => {
      if (enabled) classes.add(name);
      else classes.delete(name);
      return enabled;
    },
  } as DOMTokenList;
  const root = { classList, style: {} as CSSStyleDeclaration } as HTMLElement;
  const documentTarget = { documentElement: root } as unknown as Document;

  assert.ok(module);
  Object.defineProperty(globalThis, 'document', { configurable: true, value: documentTarget });

  try {
    applyModuleEffect(module, true);
    assert.equal(classes.has('zenx-alternate-backgrounds'), true);

    classes.clear();
    applyRootAppearance();
    assert.equal(classes.has('zenx-alternate-backgrounds'), true);

    applyModuleEffect(module, false);
    assert.equal(classes.has('zenx-alternate-backgrounds'), false);
  } finally {
    if (documentDescriptor) Object.defineProperty(globalThis, 'document', documentDescriptor);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});

test('applies emote sizing directly to the page root', (): void => {
  const module = KickModules['emote-size'];
  const properties = new Map<string, string>();
  const documentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const style = {
    getPropertyValue: (property: string): string => properties.get(property) ?? '',
    setProperty: (property: string, value: string): void => {
      properties.set(property, value);
    },
    removeProperty: (property: string): string => {
      const value = properties.get(property) ?? '';
      properties.delete(property);
      return value;
    },
  } as CSSStyleDeclaration;
  const documentTarget = { documentElement: { style } } as unknown as Document;

  assert.ok(module);
  Object.defineProperty(globalThis, 'document', { configurable: true, value: documentTarget });

  try {
    applyModuleEffect(module, 1.5);
    assert.equal(properties.get('--ZenX-chat-emote-height'), '30px');
  } finally {
    if (documentDescriptor) Object.defineProperty(globalThis, 'document', documentDescriptor);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});

test('toggle modules receive both enabled and disabled values', (): void => {
  let active = false;
  const module = DefineModule('TOGGLE', {
    category: [Categorys.Appearance, 'Colors'],
    label: 'Runtime test',
    description: 'Runtime test',
    defaultValue: false,
    effect: (enabled): void => {
      active = enabled;
    },
  });

  assert.equal(applyModuleEffect(module, false), undefined);
  assert.equal(active, false);
  applyModuleEffect(module, true);
  assert.equal(active, true);
  applyModuleEffect(module, false);
  assert.equal(active, false);
});

test('groups hidden elements with the area they affect', (): void => {
  const expectedCategories: Record<string, [number, string]> = {
    'hide-search-bar': [Categorys.Layout, 'Nav'],
    'hide-left-sidebar': [Categorys.Layout, 'Sidebar'],
    'hide-recommended-channels': [Categorys.Layout, 'Sidebar'],
    'hide-featured-stream': [Categorys.Layout, 'Browse'],
    'hide-top-categories': [Categorys.Layout, 'Browse'],
    'hide-floating-player': [Categorys.Layout, 'Browse'],
    'hide-chat-panel': [Categorys.Layout, 'Chat'],
    'hide-chat-input': [Categorys.Layout, 'Chat'],
    'hide-chat-Button': [Categorys.Layout, 'Chat'],
    'hide-channel-points': [Categorys.Layout, 'Chat'],
    'hide-kicks-button': [Categorys.Layout, 'Nav'],
    'hide-gift-shop': [Categorys.Layout, 'Chat'],
  };

  for (const [id, module] of Object.entries(HiddenElementModules)) {
    assert.deepEqual(module.category, expectedCategories[id]);
    assert.equal(module.control, 'TOGGLE');
    assert.equal(module.defaultValue, false);
  }

  const layout = createSettingsCategories(HiddenElementModules).find((category) => category.id === Categorys.Layout);
  assert.deepEqual(
    layout?.subcategories.map((subcategory) => subcategory.name),
    ['Chat', 'Nav', 'Sidebar', 'Browse'],
  );
});

test('hidden element effects add and clean up a focused style rule', (): void => {
  const module = HiddenElementModules['hide-search-bar'];
  const documentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  let appendedStyle: { textContent: string; remove: () => void } | undefined;
  let removed = false;
  const documentTarget = {
    createElement: (): { textContent: string; remove: () => void } => ({
      textContent: '',
      remove: (): void => {
        removed = true;
      },
    }),
    head: {
      append: (style: { textContent: string; remove: () => void }): void => {
        appendedStyle = style;
      },
    },
  } as unknown as Document;

  assert.ok(module);
  Object.defineProperty(globalThis, 'document', { configurable: true, value: documentTarget });

  try {
    const cleanup = applyModuleEffect(module, true);
    assert.equal(appendedStyle?.textContent, 'nav form { display: none !important; }');
    cleanup?.();
    assert.equal(removed, true);
  } finally {
    if (documentDescriptor) Object.defineProperty(globalThis, 'document', documentDescriptor);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});

test('registers left-side chat under the Experience subcategory', (): void => {
  assert.deepEqual(ChatLeftSide.category, [Categorys.Chat, 'Experience']);
  assert.equal(ChatLeftSide.control, 'TOGGLE');
  assert.equal(ChatLeftSide.defaultValue, false);
});

test('registers automatic theatre mode and raid rejection under Video', (): void => {
  assert.deepEqual(AutoTheatreMode.category, [Categorys.Video, 'Player']);
  assert.equal(AutoTheatreMode.control, 'TOGGLE');
  assert.equal(AutoTheatreMode.defaultValue, false);
  assert.deepEqual(AutoLeaveRaids.category, [Categorys.Video, 'Raids']);
  assert.equal(AutoLeaveRaids.control, 'TOGGLE');
  assert.equal(AutoLeaveRaids.defaultValue, false);
});

test('finds only inactive theatre and enabled raid controls', (): void => {
  let theatreClicks = 0;
  const theatreButton = { click: (): void => void (theatreClicks += 1) } as HTMLButtonElement;
  const player = {
    querySelector: (selector: string): HTMLButtonElement | null =>
      selector === "[data-testid='video-player-theatre-mode']" ? theatreButton : null,
  } as HTMLElement;
  const theatreDocument = {
    querySelector: (selector: string): typeof player | null => (selector === "[data-theatre='false']" ? player : null),
  } as unknown as Document;

  assert.equal(getInactiveTheatreButton(theatreDocument), theatreButton);
  const enteredPlayers = new WeakSet<HTMLElement>();
  assert.equal(enterTheatreModeOnce(theatreDocument, enteredPlayers), true);
  assert.equal(enterTheatreModeOnce(theatreDocument, enteredPlayers), false);
  assert.equal(theatreClicks, 1);

  const buttons = [
    { disabled: false, textContent: 'Cancel' },
    { disabled: true, textContent: 'Reject' },
    { disabled: false, textContent: ' Reject ' },
  ] as HTMLButtonElement[];
  const raidDocument = {
    querySelectorAll: (): HTMLButtonElement[] => buttons,
  } as unknown as Document;

  assert.equal(findRaidRejectButton(raidDocument), buttons[2]);
});

test('moves desktop chat and sidebar with reversible layout rules', (): void => {
  let css = '';
  let removed = false;
  const pageDocument = {
    createElement: (): { textContent: string; remove: () => void } => ({
      get textContent(): string {
        return css;
      },
      set textContent(value: string) {
        css = value;
      },
      remove: (): void => {
        removed = true;
      },
    }),
    head: { append: (): void => undefined },
  } as unknown as Document;

  const cleanup = moveChatToLeft(pageDocument);

  assert.match(css, /#sidebar-wrapper/gu);
  assert.match(css, /#channel-chatroom/gu);
  assert.match(css, /min-width: 1024px/gu);
  assert.match(css, /data-theatre='true'/gu);
  assert.match(css, /div:has\(> main\)/gu);
  assert.match(css, /aria-label='Loaded progress'/gu);
  cleanup();
  assert.equal(removed, true);
});

test('normalizes the signed-in Kick user for the settings sidebar', (): void => {
  assert.deepEqual(
    normalizeCurrentUser(
      { data: { id: 42, username: 'Apex', slug: 'apex' } },
      { profile_pic: 'https://kick.com/apex.png' },
    ),
    {
      id: 42,
      username: 'Apex',
      slug: 'apex',
      profileImageUrl: 'https://kick.com/apex.png',
    },
  );
});

test('reads nested Kick profile images', (): void => {
  const user = normalizeCurrentUser(
    { data: { id: 42, username: 'Apex', slug: 'apex' } },
    { user: { profile_pic: 'https://kick.com/apex.png' } },
  );

  assert.equal(user?.profileImageUrl, 'https://kick.com/apex.png');
});

test('uses the public channel slug for the current user', (): void => {
  const user = normalizeCurrentUser(
    { data: { id: 42, username: 'Apex_Tame' } },
    { slug: 'apex-tame', user: { profile_pic: 'https://kick.com/apex.png' } },
  );

  assert.equal(user?.slug, 'apex-tame');
  assert.equal(user?.profileImageUrl, 'https://kick.com/apex.png');
});

test('normalizes channel names and Kick URLs for the moderated channel list', (): void => {
  assert.equal(normalizeChannelSlug('Apex_Tame'), 'apex_tame');
  assert.equal(normalizeChannelSlug('https://kick.com/Apex-Tame/videos'), 'apex-tame');
  assert.equal(normalizeChannelSlug('@ChannelName'), 'channelname');
});

test('validates portable settings backups', (): void => {
  assert.deepEqual(
    parseSettingsBackup({
      version: 1,
      moduleSettings: { chat: true, scale: 1.25 },
      favoriteEmotes: ['kick:wave'],
    }),
    {
      version: 1,
      moduleSettings: { chat: true, scale: 1.25 },
      favoriteEmotes: ['kick:wave'],
    },
  );
  assert.equal(parseSettingsBackup({ version: 2 }), null);
});

test('builds subcategories from module definitions', (): void => {
  const chat = categories.find((category) => category.id === Categorys.Chat);

  assert.deepEqual(chat?.subcategories, [
    {
      id: 'chat',
      name: 'Chat',
      modules: [
        {
          id: 'test-chat',
          control: 'TOGGLE',
          category: [Categorys.Chat, 'Chat'],
          label: 'Test Chat',
          description: 'Test module',
          defaultValue: true,
        },
      ],
    },
  ]);
});

test('lets each module define its own subcategory', (): void => {
  const dynamicCategories = createSettingsCategories({
    appearance: DefineModule('TOGGLE', {
      category: [Categorys.Chat, 'Appearance'],
      label: 'Appearance test',
      description: 'Test module-defined placement',
      defaultValue: false,
    }),
  });
  const chat = dynamicCategories.find((category) => category.id === Categorys.Chat);

  assert.deepEqual(
    chat?.subcategories.map((subcategory) => subcategory.name),
    ['Appearance'],
  );
  assert.equal(chat?.subcategories[0]?.modules[0]?.id, 'appearance');
});

test('orders known subcategories independently of module discovery order', (): void => {
  const chatModules: Record<string, ModuleDefinition> = {};

  for (const name of [
    'Performance',
    'Moderation',
    'Highlights',
    'Emotes',
    'Input',
    'Cosmetics',
    'Appearance',
    'Experience',
  ]) {
    chatModules[name.toLocaleLowerCase()] = DefineModule('TOGGLE', {
      category: [Categorys.Chat, name],
      label: `${name} test`,
      description: 'Test deterministic settings navigation',
      defaultValue: false,
    });
  }

  const chat = createSettingsCategories(chatModules).find((category) => category.id === Categorys.Chat);

  assert.deepEqual(
    chat?.subcategories.map((subcategory) => subcategory.name),
    ['Experience', 'Appearance', 'Cosmetics', 'Input', 'Emotes', 'Highlights', 'Moderation', 'Performance'],
  );
});

test('places the category-matching subcategory first without depending on registration order', (): void => {
  const dynamicCategories = createSettingsCategories({
    player: DefineModule('TOGGLE', {
      category: [Categorys.Chat, 'Player'],
      label: 'Player test',
      description: 'Secondary subcategory',
      defaultValue: false,
    }),
    chat: DefineModule('TOGGLE', {
      category: [Categorys.Chat, 'Chat'],
      label: 'Chat test',
      description: 'Primary subcategory',
      defaultValue: false,
    }),
  });
  const chat = dynamicCategories.find((category) => category.id === Categorys.Chat);

  assert.deepEqual(
    chat?.subcategories.map((subcategory) => subcategory.name),
    ['Chat', 'Player'],
  );
  assert.equal(isPrimarySubcategory('Video', 'video'), true);
  assert.equal(isPrimarySubcategory('Chat', 'Player'), false);
});

test('creates stable anchors for scrolling between dynamic subcategories', (): void => {
  assert.equal(getSubcategoryAnchorId(Categorys.Chat, 'player'), 'zenx-settings-3-player');
});

test('keeps Home as a standalone page while modules populate other categories', (): void => {
  const home = categories.find((category) => category.id === Categorys.Home);

  assert.deepEqual(home?.subcategories, []);
});

test('defaults to the first fixed category', (): void => {
  assert.deepEqual(getDefaultSelection(categories), {
    categoryId: Categorys.Home,
    subcategoryId: null,
  });
});

test('resolves one selected subcategory without relying on scrolling', (): void => {
  const location = findSettingsLocation(categories, {
    categoryId: Categorys.Chat,
    subcategoryId: 'chat',
  });

  assert.equal(location.category.name, 'Chat');
  assert.equal(location.subcategory?.name, 'Chat');
});

test('keeps the current subcategory active until the next heading reaches the sticky line', (): void => {
  const positions = [
    { id: 'layout', top: 80 },
    { id: 'browsing', top: 320 },
    { id: 'chat-controls', top: 640 },
  ];

  assert.equal(getVisibleSubcategoryId(positions, 100, false), 'layout');
  assert.equal(getVisibleSubcategoryId(positions, 320, false), 'browsing');
  assert.equal(getVisibleSubcategoryId(positions, 100, true), 'chat-controls');
  assert.equal(getSubcategoryActivationLine(50, 500, 0), 84);
  assert.equal(getSubcategoryActivationLine(50, 500, 120), 250);
});

test('falls back to the first subcategory when a selection is stale', (): void => {
  const location = findSettingsLocation(categories, {
    categoryId: Categorys.Chat,
    subcategoryId: 'removed-setting',
  });

  assert.equal(location.category.name, 'Chat');
  assert.equal(location.subcategory?.name, 'Chat');
});

test('keeps reusable tooltips inside the viewport and aligned to their trigger', (): void => {
  const position = getTooltipPosition(
    { top: 4, right: 34, bottom: 24, left: 4, width: 30, height: 20 },
    { top: 0, right: 100, bottom: 40, left: 0, width: 100, height: 40 },
    'top',
    320,
    180,
  );

  assert.deepEqual(position, { top: 8, left: 8, arrowOffset: 11 });

  const startAligned = getTooltipPosition(
    { top: 40, right: 120, bottom: 60, left: 80, width: 40, height: 20 },
    { top: 0, right: 100, bottom: 60, left: 0, width: 100, height: 60 },
    'right',
    400,
    200,
    'start',
  );

  assert.deepEqual(startAligned, { top: 40, left: 128, arrowOffset: 10 });
});
