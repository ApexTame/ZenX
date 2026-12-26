import { asRecord } from '~/common/objects';
import { parseChatEvent } from '~/common/chat/events';
import { tokenizeChatMessage } from '~/common/chat/tokenizeChatMessage';
import type { EmoteMap } from '~/types/emotes';

export interface TimelineEmote {
  id: string;
  name: string;
  imageUrl: string;
  count: number;
  firstSeen: number;
  provider: 'kick' | 'seventv';
}

export interface TimelineMarker {
  id: string;
  kind: 'spike' | 'raid' | 'subscription' | 'gift' | 'emote';
  time: number;
  label: string;
  emote?: TimelineEmote;
}

export interface TimelineBin {
  start: number;
  end: number;
  rate: number;
  sampleCount: number;
  sampleStart: number | null;
  sampleEnd: number | null;
  emoteSamples: { content: string; time: number }[];
  emotes: TimelineEmote[];
  events: TimelineMarker[];
  loaded: boolean;
}

function metadataRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'string') return asRecord(value);
  try {
    return asRecord(JSON.parse(value));
  } catch {
    return null;
  }
}

function readEvent(message: Record<string, unknown>, time: number): TimelineMarker | null {
  const metadata = metadataRecord(message.metadata);
  const name = typeof metadata?.event === 'string' ? metadata.event : message.type;
  const event =
    message.type === 'celebration'
      ? parseChatEvent('ChatMessageEvent', message)
      : typeof name === 'string'
        ? parseChatEvent(name, metadata?.payload ?? metadata?.data ?? metadata ?? message)
        : null;
  if (!event) return null;
  const id = `${String(message.id ?? time)}:${event.kind}`;
  if (event.kind === 'raid')
    return { id, kind: 'raid', time, label: `Raid from ${event.username} · ${event.viewers} viewers` };
  if (event.kind === 'sub' || event.kind === 'celebration')
    return { id, kind: 'subscription', time, label: `${event.username} subscribed · ${event.months} months` };
  if (event.kind === 'gift')
    return { id, kind: 'gift', time, label: `${event.username} gifted ${event.count} subscriptions` };
  return null;
}

export function createTimelineBin(start: number, end: number): TimelineBin {
  return {
    start,
    end,
    rate: 0,
    sampleCount: 0,
    sampleStart: null,
    sampleEnd: null,
    emoteSamples: [],
    emotes: [],
    events: [],
    loaded: false,
  };
}

export function analyzeTimelineSample(
  messages: unknown[],
  bin: TimelineBin,
  startedAt: number,
  emotes: EmoteMap,
): TimelineBin {
  const seen = new Set<string>();
  const samples: Array<{ message: Record<string, unknown>; time: number }> = [];
  for (const value of messages) {
    const message = asRecord(value);
    if (!message || typeof message.created_at !== 'string') continue;
    const time = (Date.parse(message.created_at) - startedAt) / 1_000;
    if (!Number.isFinite(time) || time < bin.start || time >= bin.end) continue;
    if (typeof message.id === 'string') {
      if (seen.has(message.id)) continue;
      seen.add(message.id);
    }
    samples.push({ message, time });
  }
  const events = new Map<string, TimelineMarker>();
  const times = samples.map((sample) => sample.time);
  const emoteSamples: TimelineBin['emoteSamples'] = [];
  for (const { message, time } of samples) {
    try {
      const event = readEvent(message, time);
      if (event && events.size < 16) events.set(event.id, event);
    } catch {
      // A malformed event must not discard the rest of a successful chat sample.
    }
    if (typeof message.content !== 'string' || !message.content.trim()) continue;
    if (message.type !== 'message' && message.type !== 'reply') continue;
    emoteSamples.push({ content: message.content, time });
  }
  const sampleStart = times.length ? Math.min(...times) : null;
  const sampleEnd = times.length ? Math.max(...times) : null;
  // A page wholly inside a busy interval observes its tail, not the whole interval.
  const span =
    samples.length > 1 && samples.length === messages.length && sampleStart !== null
      ? bin.end - sampleStart
      : bin.end - bin.start;
  return {
    ...bin,
    loaded: true,
    rate: (emoteSamples.length / Math.max(1, span)) * 60,
    sampleCount: emoteSamples.length,
    sampleStart,
    sampleEnd,
    emoteSamples,
    emotes: getTimelineEmotes(emoteSamples, emotes),
    events: [...events.values()].sort((left, right) => left.time - right.time),
  };
}

export function getTimelineEmotes(samples: TimelineBin['emoteSamples'], emotes: EmoteMap): TimelineEmote[] {
  const counts = new Map<string, TimelineEmote>();
  for (const { content, time } of samples) {
    for (const token of tokenizeChatMessage(content, emotes)) {
      if (token.kind !== 'emote') continue;
      const provider = token.provider ?? 'kick';
      const key = `${provider}:${token.id}`;
      const previous = counts.get(key);
      if (previous) {
        previous.count += 1;
        previous.firstSeen = Math.min(previous.firstSeen, time);
      } else
        counts.set(key, {
          id: token.id,
          name: token.name,
          imageUrl: token.imageUrl ?? `https://files.kick.com/emotes/${token.id}/fullsize`,
          provider,
          count: 1,
          firstSeen: time,
        });
    }
  }
  return [...counts.values()]
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name))
    .slice(0, 4);
}

export function getTimelineMarkers(bins: TimelineBin[]): TimelineMarker[] {
  const loaded = bins.filter((bin) => bin.loaded);
  const rates = loaded
    .map((bin) => bin.rate)
    .filter((rate) => rate > 0)
    .sort((left, right) => left - right);
  const baseline = rates[Math.floor(rates.length / 2)] ?? 0;
  const candidates = bins
    .flatMap((bin, index) => {
      if (loaded.length < 8 || !bin.loaded || bin.sampleCount < 4 || bin.rate < Math.max(10, baseline * 2)) return [];
      if (bin.rate < (bins[index - 1]?.rate ?? 0) || bin.rate <= (bins[index + 1]?.rate ?? 0)) return [];
      return [{ bin, index }];
    })
    .sort((left, right) => right.bin.rate - left.bin.rate);
  const selected: number[] = [];
  const spikes: TimelineMarker[] = [];
  for (const { bin, index } of candidates) {
    if (spikes.length >= 12) break;
    if (selected.some((previous) => Math.abs(previous - index) < 2)) continue;
    selected.push(index);
    spikes.push({
      id: `spike:${index}`,
      kind: 'spike',
      time: ((bin.sampleStart ?? bin.start) + (bin.sampleEnd ?? bin.end)) / 2,
      label: 'Chat spike · sampled activity',
    });
  }
  const momentCandidates = bins
    .flatMap((bin, index) => {
      if (!bin.loaded) return [];
      return bin.emotes
        .filter(
          (emote) =>
            emote.count >= 2 &&
            Number.isFinite(emote.firstSeen) &&
            emote.firstSeen >= bin.start &&
            emote.firstSeen < bin.end,
        )
        .map((emote) => ({ emote, index }));
    })
    .sort((left, right) => right.emote.count - left.emote.count || left.emote.firstSeen - right.emote.firstSeen);
  const moments: TimelineMarker[] = [];
  const momentBins: number[] = [];
  const spacing = Math.max(0, (bins.at(-1)?.end ?? 0) - (bins[0]?.start ?? 0)) * 0.07;
  for (const { emote, index } of momentCandidates) {
    if (moments.length >= 12) break;
    if (moments.some((previous) => previous.emote?.provider === emote.provider && previous.emote.id === emote.id))
      continue;
    if (momentBins.some((previous) => Math.abs(previous - index) < 2)) continue;
    if (moments.some((previous) => Math.abs(previous.time - emote.firstSeen) < spacing)) continue;
    momentBins.push(index);
    moments.push({
      id: `emote:${index}:${emote.provider}:${emote.id}`,
      kind: 'emote',
      time: emote.firstSeen,
      label: `${emote.name} · ${emote.count} sampled uses`,
      emote,
    });
  }
  const priority = { raid: 0, gift: 1, subscription: 2, emote: 3, spike: 4 };
  const events = loaded
    .flatMap((bin) => bin.events)
    .sort((left, right) => priority[left.kind] - priority[right.kind] || left.time - right.time);
  return [...events, ...moments, ...spikes].slice(0, 96).sort((left, right) => left.time - right.time);
}
