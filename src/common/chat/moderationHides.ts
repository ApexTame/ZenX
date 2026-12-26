import { clearInactiveModerationHide, getModerationHides } from '~/db/moderation';
import type { ModerationHideRecord } from '~/db/moderation';
import { isUserModerationActive } from '~/lib/Kick/getUser';

export async function getActiveModerationHides(
  channelSlug: string,
  signal: AbortSignal,
): Promise<ModerationHideRecord[]> {
  const records = await getModerationHides(channelSlug);
  signal.throwIfAborted();
  const active = await Promise.all(
    records.map(async (record): Promise<ModerationHideRecord | null> => {
      if (record.kind === 'message') return record;
      const restricted = await isUserModerationActive(channelSlug, record.target, signal);
      signal.throwIfAborted();
      if (restricted !== false) return record;
      return clearInactiveModerationHide(record, signal);
    }),
  );
  return active.filter((record): record is ModerationHideRecord => record !== null);
}
