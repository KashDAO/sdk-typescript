/**
 * `generateAccountSecret()` (AS-54): 32 bytes from the platform CSPRNG,
 * base64url without padding, and no weaker fallback.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { ACCOUNT_SECRET_PATTERN, generateAccountSecret } from '../../src/accounts.js';
import { KashError } from '../../src/index.js';

/** The reference encoding, from Node's own codec. */
function nodeBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

describe('generateAccountSecret', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('generateAccountSecret is 43 base64url characters from 32 random bytes, different every call (AS-54)', () => {
    const drawn: Uint8Array[] = [];
    const real = globalThis.crypto;
    const spy = vi
      .spyOn(real, 'getRandomValues')
      .mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
        const bytes = array as unknown as Uint8Array;
        for (let i = 0; i < bytes.length; i += 1)
          bytes[i] = (i * 37 + drawn.length * 101 + 255) % 256;
        drawn.push(Uint8Array.from(bytes));
        return array;
      });

    const first = generateAccountSecret();
    const second = generateAccountSecret();

    expect(spy).toHaveBeenCalledTimes(2);
    expect(drawn.map((bytes) => bytes.length)).toEqual([32, 32]);
    expect(first).toBe(nodeBase64Url(drawn[0]!));
    expect(second).toBe(nodeBase64Url(drawn[1]!));
    expect(first).toHaveLength(43);
    expect(first).toMatch(ACCOUNT_SECRET_PATTERN);
    expect(first).not.toBe(second);
    // Byte values that encode to `-` and `_` (62 and 63) use the URL alphabet.
    expect(first.includes('+') || first.includes('/') || first.includes('=')).toBe(false);
  });

  it('draws real randomness: 64 secrets are distinct and every one fits the pattern', () => {
    const secrets = Array.from({ length: 64 }, () => generateAccountSecret());
    expect(new Set(secrets).size).toBe(64);
    for (const secret of secrets) expect(secret).toMatch(ACCOUNT_SECRET_PATTERN);
  });

  it('encodes the edge bytes exactly as RFC 4648 base64url does', () => {
    for (const fill of [0x00, 0xff, 0xfb, 0x3e]) {
      vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementationOnce(
        <T extends ArrayBufferView | null>(array: T): T => {
          (array as unknown as Uint8Array).fill(fill);
          return array;
        }
      );
      expect(generateAccountSecret()).toBe(nodeBase64Url(new Uint8Array(32).fill(fill)));
    }
  });

  it('refuses without a CSPRNG and never falls back (AS-54)', () => {
    // The shipped `@kashdao/sdk/accounts` bundle has its own copy of the
    // error classes, so the contract is the cross-copy brand and the code,
    // never `instanceof` against the root's class (the runtime smoke checks
    // the built bundles).
    const thrown = (): unknown => {
      try {
        generateAccountSecret();
        return undefined;
      } catch (e) {
        return e;
      }
    };
    const random = vi.spyOn(Math, 'random');
    vi.stubGlobal('crypto', undefined);
    const err = thrown();
    expect(KashError.isKashError(err)).toBe(true);
    expect((err as KashError).code).toBe('SDK_RANDOMNESS_UNAVAILABLE');
    expect(random).not.toHaveBeenCalled();

    vi.stubGlobal('crypto', { randomUUID: () => '00000000-0000-4000-8000-000000000000' });
    const partial = thrown();
    expect(KashError.isKashError(partial)).toBe(true);
    expect((partial as KashError).code).toBe('SDK_RANDOMNESS_UNAVAILABLE');
    expect(random).not.toHaveBeenCalled();
  });
});
