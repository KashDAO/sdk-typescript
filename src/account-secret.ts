/**
 * The account secret: the owner credential of an agent account.
 *
 * An agent generates it, sends it once with `accounts.signUp()`, and keeps
 * it: with the sign-up id it issues, recovers and revokes the account's API
 * keys. Kash stores only its SHA-256 and never returns it, so a lost secret
 * cannot be recovered. Store it before the sign-up request is sent, so a
 * crash or a lost answer never leaves an account whose secret nobody holds.
 */

import { KashConfigurationError } from './errors.js';

/** The only account secret shape the API accepts: 43 base64url characters (256 random bits). */
export const ACCOUNT_SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** The bytes of randomness in one secret. */
const ACCOUNT_SECRET_BYTES = 32;

const BASE64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * A new account secret: 32 bytes from `globalThis.crypto.getRandomValues`,
 * base64url-encoded without padding (43 characters). A host without a
 * cryptographic random source throws `KashConfigurationError`
 * (`SDK_RANDOMNESS_UNAVAILABLE`); there is no weaker fallback.
 *
 * @example
 * ```ts
 * const accountSecret = generateAccountSecret();
 * await saveSecurely(accountSecret); // before signUp sends it
 * const signup = await kash.accounts.signUp({ termsVersion, accountSecret });
 * ```
 */
export function generateAccountSecret(): string {
  const random = (globalThis as { crypto?: Partial<Crypto> }).crypto;
  if (typeof random?.getRandomValues !== 'function') {
    throw new KashConfigurationError(
      '@kashdao/sdk: no cryptographic random source (globalThis.crypto.getRandomValues) ' +
        'is available, so no account secret can be generated. Generate 32 random bytes ' +
        'yourself and pass them, base64url-encoded, as accountSecret.',
      { code: 'SDK_RANDOMNESS_UNAVAILABLE' }
    );
  }
  return toBase64Url(random.getRandomValues(new Uint8Array(ACCOUNT_SECRET_BYTES)));
}

/** RFC 4648 §5 without padding. Written out so it needs neither `Buffer` nor `btoa`. */
function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    const chunk = (b0 << 16) | ((b1 ?? 0) << 8) | (b2 ?? 0);
    out += BASE64URL_ALPHABET[(chunk >> 18) & 63];
    out += BASE64URL_ALPHABET[(chunk >> 12) & 63];
    if (b1 !== undefined) out += BASE64URL_ALPHABET[(chunk >> 6) & 63];
    if (b2 !== undefined) out += BASE64URL_ALPHABET[chunk & 63];
  }
  return out;
}
