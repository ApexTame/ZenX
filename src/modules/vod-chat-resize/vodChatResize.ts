export const VodChatWidthSettingId = 'vod-chat-custom-width';
export const VodChatDefaultWidthSettingId = 'vod-chat-default-width';
export const VodChatWidthDefault = 340;
export const VodChatWidthMin = 280;
export const VodChatWidthMax = 420;

export function clampVodChatWidth(width: number): number {
  if (!Number.isFinite(width)) return VodChatWidthDefault;
  return Math.min(VodChatWidthMax, Math.max(VodChatWidthMin, Math.round(width)));
}

export function parseVodChatWidth(value: string): number {
  const normalizedValue = value.trim();
  if (!normalizedValue) return VodChatWidthDefault;
  return clampVodChatWidth(Number(normalizedValue));
}

export function getInitialChatWidth(kickWidth: string, measuredWidth: number): number {
  const parsedKickWidth = Number.parseFloat(kickWidth);
  return clampVodChatWidth(Number.isFinite(parsedKickWidth) ? parsedKickWidth : measuredWidth);
}

export function getDraggedVodChatWidth(startWidth: number, startX: number, pointerX: number): number {
  return clampVodChatWidth(startWidth + startX - pointerX);
}
