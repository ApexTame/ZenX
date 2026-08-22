import { asRecord } from '~/common/objects';
import type { ChatEmote, SeventvEmoteUpdate } from '~/types/emotes';

interface SeventvUpdateContext {
  channelSlug: string;
  setId: string;
  setName: string;
  avatarUrl?: string;
}

function getText(value: unknown, key: string): string | null {
  const property = asRecord(value)?.[key];
  return typeof property === 'string' && property.trim() ? property.trim() : null;
}

function parseEmote(value: unknown, context: SeventvUpdateContext): ChatEmote | null {
  const activeEmote = asRecord(value);
  const data = asRecord(activeEmote?.data);
  const id = getText(data, 'id') ?? getText(activeEmote, 'id');
  const name = getText(activeEmote, 'name');
  if (!id || !name) return null;

  return {
    id,
    name,
    imageUrl: `https://cdn.7tv.app/emote/${id}/2x.webp`,
    provider: 'seventv',
    scope: 'channel',
    setName: context.setName,
    ...(context.avatarUrl ? { avatarUrl: context.avatarUrl } : {}),
  };
}

function parseChanges(
  changes: unknown,
  action: SeventvEmoteUpdate['action'],
  context: SeventvUpdateContext,
  actor: string | null,
  sequence: number,
): SeventvEmoteUpdate[] {
  if (!Array.isArray(changes)) return [];

  return changes.flatMap((rawChange, index) => {
    const change = asRecord(rawChange);
    if (!change || (typeof change.key === 'string' && !change.key.startsWith('emotes'))) return [];
    const value = action === 'removed' ? (change.old_value ?? change.value) : change.value;
    const emote = parseEmote(value, context);
    if (!emote) return [];

    return [
      {
        id: `seventv-${context.setId}-${sequence}-${action}-${emote.id}-${index}`,
        channelSlug: context.channelSlug,
        action,
        actor,
        emote,
      },
    ];
  });
}

export function parseSeventvEmoteUpdates(payload: unknown, context: SeventvUpdateContext): SeventvEmoteUpdate[] {
  const envelope = asRecord(payload);
  const dispatch = asRecord(envelope?.d);
  const body = asRecord(dispatch?.body);
  if (envelope?.op !== 0 || dispatch?.type !== 'emote_set.update' || body?.id !== context.setId) return [];

  const actor = getText(body?.actor, 'display_name') ?? getText(body?.actor, 'username');
  const sequence = typeof envelope.s === 'number' ? envelope.s : Date.now();
  return [
    ...parseChanges(body.pushed, 'added', context, actor, sequence),
    ...parseChanges(body.pulled, 'removed', context, actor, sequence),
  ];
}

export function applySeventvEmoteUpdate(
  emotes: ChatEmote[],
  update: SeventvEmoteUpdate,
): ChatEmote[] {
  const withoutCurrent = emotes.filter(
    (emote) => !(emote.provider === 'seventv' && emote.scope === 'channel' && emote.id === update.emote.id),
  );
  return update.action === 'added' ? [...withoutCurrent, update.emote] : withoutCurrent;
}
