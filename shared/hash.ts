import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

export const sha256Hex = (text: string): string => bytesToHex(sha256(utf8ToBytes(text)));

/**
 * How much of a site's hash the extension sends when it asks for live counts.
 * Four hex characters split the web into 65,536 groups, so one request fits
 * thousands of registered domains and doesn't say which one is open.
 */
export const HASH_PREFIX_LENGTH = 4;

function leadingZeroBits(bytes: Uint8Array): number {
  let bits = 0;
  for (const byte of bytes) {
    if (byte === 0) {
      bits += 8;
      continue;
    }
    return bits + Math.clz32(byte) - 24;
  }
  return bits;
}

/** Proof of work: makes creating thousands of fake reporters cost real computing time. */
export const checkWork = (challenge: string, nonce: number, bits: number): boolean =>
  leadingZeroBits(sha256(utf8ToBytes(`${challenge}:${nonce}`))) >= bits;

/** Works in slices so the caller's event loop stays responsive. */
export async function solveWork(challenge: string, bits: number): Promise<number> {
  for (let nonce = 0; ; nonce++) {
    if (checkWork(challenge, nonce, bits)) return nonce;
    if (nonce % 20_000 === 19_999) await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
