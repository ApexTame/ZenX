import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Categorys } from '~/app/settings/settings';
import {
  clampVodChatWidth,
  getDraggedVodChatWidth,
  getInitialChatWidth,
  parseVodChatWidth,
  VodChatWidthDefault,
  VodChatDefaultWidthSettingId,
  VodChatWidthMax,
  VodChatWidthMin,
  VodChatWidthSettingId,
} from '~/modules/vod-chat-resize/vodChatResize';
import { ModuleId, Modules } from '~/modules/vod-chat-resize/vodChatResizeModule';

test('places chat resizing and its dependent custom width setting in Chat Appearance', () => {
  assert.deepEqual(Modules[ModuleId].category, [Categorys.Chat, 'Appearance']);
  assert.equal(Modules[ModuleId].control, 'TOGGLE');
  assert.equal(Modules[ModuleId].defaultValue, true);
  assert.equal(Modules[VodChatWidthSettingId].control, 'TEXT');
  assert.equal(Modules[VodChatWidthSettingId].defaultValue, String(VodChatWidthDefault));
  assert.equal(Modules[VodChatWidthSettingId].defaultSetting, VodChatDefaultWidthSettingId);
  assert.equal(
    Modules[VodChatWidthSettingId].control === 'TEXT' ? Modules[VodChatWidthSettingId].placeholder : '',
    '340',
  );
  assert.deepEqual(Modules[VodChatWidthSettingId].disabledIf, { setting: ModuleId, equals: false });
});

test('keeps VOD chat width inside Kick native limits', () => {
  assert.equal(VodChatWidthMin, 220);
  assert.equal(parseVodChatWidth(''), VodChatWidthDefault);
  assert.equal(parseVodChatWidth('360'), 360);
  assert.equal(parseVodChatWidth('invalid'), VodChatWidthDefault);
  assert.equal(clampVodChatWidth(100), VodChatWidthMin);
  assert.equal(clampVodChatWidth(900), VodChatWidthMax);
});

test('starts from the user existing Kick chat width', () => {
  assert.equal(getInitialChatWidth('358px', 340), 358);
  assert.equal(getInitialChatWidth('', 365), 365);
});

test('turns left-edge pointer movement into chat width', () => {
  assert.equal(getDraggedVodChatWidth(340, 1_000, 980), 360);
  assert.equal(getDraggedVodChatWidth(340, 1_000, 1_020), 320);
});

test('mounts one React handle on live and VOD chat using short native selectors', () => {
  const mountSource = readFileSync(new URL('./mountVodChatResize.tsx', import.meta.url), 'utf8');
  const handleSource = readFileSync(new URL('./VodChatResizeHandle.tsx', import.meta.url), 'utf8');
  const controlSource = readFileSync(
    new URL('../../app/settings/components/Inputs/Control.tsx', import.meta.url),
    'utf8',
  );
  const styles = readFileSync(new URL('../../assets/Scss/modules/vod-chat-resize.scss', import.meta.url), 'utf8');

  assert.match(mountSource, /getKickRoute/u);
  assert.match(mountSource, /getElementById\('channel-chatroom'\)/u);
  assert.match(mountSource, /route\.kind !== 'channel' && route\.kind !== 'vod'/u);
  assert.match(mountSource, /:scope > \[aria-label="Resize chatroom"\]/u);
  assert.match(mountSource, /zenx-vod-chat-native-resize-hidden/u);
  assert.match(mountSource, /createRoot\(host\)/u);
  assert.match(mountSource, /parent\.prepend\(host\)/u);
  assert.match(mountSource, /setModuleSetting\(VodChatWidthSettingId/u);
  assert.match(mountSource, /VodChatDefaultWidthSettingId/u);
  assert.match(mountSource, /if \(!mountedChat \|\| !resizeEnabled\)/u);
  assert.match(mountSource, /root\.render\(null\)/u);
  assert.match(mountSource, /setModuleSetting\(VodChatDefaultWidthSettingId/u);
  assert.match(mountSource, /\[aria-label="Chat window width"\] \[role="radio"\]/u);
  assert.match(mountSource, /document\.addEventListener\('click', handleNativeWidth\)/u);
  assert.match(mountSource, /saveDefaultWidth\(width\)/u);
  assert.equal(VodChatDefaultWidthSettingId, 'vod-chat-default-width');
  assert.match(mountSource, /getComputedStyle\(document\.documentElement\)/u);
  assert.match(mountSource, /parent\.style\.setProperty\('--chat-width'/u);
  assert.doesNotMatch(handleSource, /documentElement\.style\.setProperty/u);
  assert.doesNotMatch(mountSource, /querySelector\('[^']{80}/u);
  assert.match(handleSource, /aria-label="Resize chatroom"/u);
  assert.doesNotMatch(handleSource, /hasCustomWidth/u);
  assert.match(handleSource, /chat\.getBoundingClientRect\(\)\.width/u);
  assert.match(handleSource, /createPortal/u);
  assert.match(handleSource, /setTooltip\(\{ width: nextWidth, x: event\.clientX, y: event\.clientY \}\)/u);
  assert.match(handleSource, /\{tooltip\.width\}px/u);
  assert.match(handleSource, /onPointerDown/u);
  assert.match(handleSource, /ArrowLeft/u);
  assert.match(styles, /width: 0\.25rem;/u);
  assert.match(styles, /background: var\(--ZenX-kick\);/u);
  assert.match(styles, /cursor: ew-resize;/u);
  assert.match(styles, /opacity: 0;/u);
  assert.match(styles, /transition: opacity 200ms;/u);
  assert.match(styles, /\.zenx-vod-chat-resize-tooltip/u);
  assert.match(styles, /transform: translate\(calc\(-100% - 0\.625rem\), -50%\);/u);
  assert.match(controlSource, /subscribeModuleSetting\(settingId, applyDefault\)/u);
  assert.match(controlSource, /const changed = !Object\.is\(value, defaultValue\)/u);
  assert.match(controlSource, /updateValue\(defaultValue\)/u);
});
