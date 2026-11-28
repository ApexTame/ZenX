/*
 * Exact-token 64-bit hash table derived from cuss@2.2.0 (MIT License)
 * Copyright (c) 2016 Titus Wormer <tituswormer@gmail.com>
 *
 * Source filter: English entries in cuss@2.2.0 with sureness rating >= 1
 * (excluding clean everyday/gaming topic words on rating 1) whose normalized
 * form is a single token of length >= 3 (1450 unique tokens, 0 collisions).
 *
 * Fingerprint: dual independent 32-bit FNV-1a hashes (h1, h2) stored sorted
 * ascending as little-endian Uint32 pairs (8 bytes/entry) encoded in Base64.
 * Decoded lazily on first lookup so extension startup pays zero cost.
 */

const PackedHashTableBase64 = [
  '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',
].join('');

let decodedPairs: Uint32Array | null = null;

function hashTokenPair(token: string): [number, number] {
  let h1 = 0x811c9dc5;
  let h2 = 0x84222325;
  for (let i = 0; i < token.length; i += 1) {
    const code = token.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + 0x9e3779b9;
    h2 = Math.imul(h2, 0x010001a5);
  }
  return [h1 >>> 0, h2 >>> 0];
}

function getHashPairs(): Uint32Array {
  if (decodedPairs) return decodedPairs;

  const binary = atob(PackedHashTableBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  const pairCount = Math.floor(bytes.length / 8);
  const pairs = new Uint32Array(pairCount * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < pairCount; i += 1) {
    pairs[i * 2] = view.getUint32(i * 8, true);
    pairs[i * 2 + 1] = view.getUint32(i * 8 + 4, true);
  }

  decodedPairs = pairs;
  return pairs;
}

/**
 * Exact-match check on an already-normalized lowercase transcript token.
 * Uses binary search over sorted 64-bit hash pairs (zero allocations per call).
 */
export function isProfaneToken(token: string): boolean {
  if (token.length < 3) return false;

  const pairs = getHashPairs();
  const [targetHi, targetLo] = hashTokenPair(token);
  let low = 0;
  let high = (pairs.length >>> 1) - 1;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    const offset = mid << 1;
    const hi = pairs[offset]!;
    if (hi < targetHi) {
      low = mid + 1;
    } else if (hi > targetHi) {
      high = mid - 1;
    } else {
      const lo = pairs[offset + 1]!;
      if (lo === targetLo) return true;
      if (lo < targetLo) low = mid + 1;
      else high = mid - 1;
    }
  }

  return false;
}
