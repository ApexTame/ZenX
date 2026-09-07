import { clearModeratedUser, getModerationHides } from '~/db/moderation';
import type { ModerationHideRecord } from '~/db/moderation';
import { isUserModerationActive } from '~/lib/Kick/getUser';

export async function getActiveModerationHides(
  channelSlug: string,
  signal: AbortSignal,
): Promise<ModerationHideRecord[]> {
  const records = await getModerationHides(channelSlug);
  const active = await Promise.all(
    records.map(async (record): Promise<ModerationHideRecord | null> => {
      if (record.kind === 'message') return record;
      const restricted = await isUserModerationActive(channelSlug, record.target, signal);
      if (restricted) return record;
      await clearModeratedUser(channelSlug, record.target);
      return null;
    }),
  );
  return active.filter((record): record is ModerationHideRecord => record !== null);
}
