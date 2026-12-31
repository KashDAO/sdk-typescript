/**
 * The client-side checks of the account-secret routes, shared by
 * `AccountsClient` and the testing mock so both refuse the same input.
 *
 * Every refusal names the field and the rule, never the value: the account
 * secret must never reach an error message, its issues or `toJSON()`.
 */

import { ACCOUNT_KEY_MAX_SCOPES, ACCOUNT_NAME_MAX_LENGTH } from '../account-scopes.js';
import { ACCOUNT_SECRET_PATTERN } from '../account-secret.js';
import { KashConfigurationError, KashValidationError } from '../errors.js';

import { autoIdempotencyKey } from './idempotency-key.js';

import type { AccountKeyRequest } from '../clients/accounts.js';

/** The longest Terms version the API takes. */
const TERMS_VERSION_MAX_LENGTH = 64;

/** A Unicode control character (C0 including U+0000, DEL, C1): the API refuses them in a sign-up name. */
const CONTROL_CHARACTER = /\p{Cc}/u;

/**
 * Throw `KashValidationError` (`SDK_VALIDATION`, path `accountSecret`) unless
 * `secret` has the shape the API takes. The message and the issue name the
 * field and the rule, never the value.
 */
export function checkAccountSecret(label: string, secret: unknown): asserts secret is string {
  if (typeof secret !== 'string' || !ACCOUNT_SECRET_PATTERN.test(secret)) {
    throw invalid(label, 'accountSecret', 'must be exactly 43 base64url characters');
  }
}

/**
 * Check a rotation's new secret: the account secret's shape, and not the
 * current secret (the API refuses that `400 ACCOUNT_SECRET_UNCHANGED`). Names
 * the field, never either value.
 */
export function checkNewAccountSecret(label: string, current: string, next: unknown): void {
  if (typeof next !== 'string' || !ACCOUNT_SECRET_PATTERN.test(next)) {
    throw invalid(label, 'newAccountSecret', 'must be exactly 43 base64url characters');
  }
  if (next === current) {
    throw invalid(label, 'newAccountSecret', 'must differ from the current accountSecret');
  }
}

/** Check a key request client-side and return the exact body sent. */
export function keyRequestPayload(
  label: string,
  body: AccountKeyRequest
): {
  readonly accountSecret: string;
  readonly name: string;
  readonly scopes?: readonly string[];
  readonly webhookUrl?: string;
} {
  checkAccountSecret(label, body.accountSecret);
  checkName(label, body.name);
  if (body.scopes !== undefined) checkScopes(label, body.scopes);
  if (body.webhookUrl !== undefined) checkWebhookUrl(label, body.webhookUrl);
  return {
    accountSecret: body.accountSecret,
    name: body.name,
    ...(body.scopes === undefined ? {} : { scopes: [...body.scopes] }),
    ...(body.webhookUrl === undefined ? {} : { webhookUrl: body.webhookUrl }),
  };
}

/** The longest webhook URL the API takes (`MAX_WEBHOOK_URL_LENGTH`; a private contract test pins the two). */
export const WEBHOOK_URL_MAX_LENGTH = 2_048;

/**
 * Check a key's `webhookUrl` client-side: an absolute URL of at most
 * {@link WEBHOOK_URL_MAX_LENGTH} characters. Whether Kash delivers to it
 * (HTTPS, an allowed port, no username or password, no private, loopback or
 * link-local address) is the API's check (`400 WEBHOOK_URL_INVALID`, nothing written): a local API
 * also accepts `http:`, so the SDK leaves the scheme to the API it calls.
 */
export function checkWebhookUrl(label: string, url: unknown): void {
  const rule = `must be an absolute http(s) URL of at most ${WEBHOOK_URL_MAX_LENGTH} characters`;
  if (typeof url !== 'string' || url.length === 0 || url.length > WEBHOOK_URL_MAX_LENGTH) {
    throw invalid(label, 'webhookUrl', rule);
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw invalid(label, 'webhookUrl', rule);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw invalid(label, 'webhookUrl', rule);
  }
}

/** Check the sign-up's Terms version: the caller's, 1 to 64 characters. */
export function checkTermsVersion(label: string, termsVersion: unknown): void {
  if (
    typeof termsVersion !== 'string' ||
    termsVersion.length === 0 ||
    termsVersion.length > TERMS_VERSION_MAX_LENGTH
  ) {
    throw invalid(
      label,
      'termsVersion',
      `is required: the Kash Terms of Use version your operator accepts, up to ${TERMS_VERSION_MAX_LENGTH} characters`
    );
  }
}

/** Check a sign-up name: 1 to 80 characters, no control characters. */
export function checkSignupName(label: string, name: unknown): void {
  checkName(label, name);
  if (CONTROL_CHARACTER.test(name)) {
    throw invalid(label, 'name', 'must have no control characters');
  }
}

function checkName(label: string, name: unknown): asserts name is string {
  if (typeof name !== 'string' || name.length === 0 || name.length > ACCOUNT_NAME_MAX_LENGTH) {
    throw invalid(label, 'name', `must be 1 to ${ACCOUNT_NAME_MAX_LENGTH} characters`);
  }
}

function checkScopes(label: string, scopes: unknown): void {
  const valid =
    Array.isArray(scopes) &&
    scopes.length >= 1 &&
    scopes.length <= ACCOUNT_KEY_MAX_SCOPES &&
    scopes.every((scope) => typeof scope === 'string' && scope.length > 0) &&
    new Set(scopes).size === scopes.length;
  if (!valid) {
    throw invalid(
      label,
      'scopes',
      `must be 1 to ${ACCOUNT_KEY_MAX_SCOPES} scopes, none repeated; omit it for the default scopes`
    );
  }
}

function invalid(label: string, path: string, rule: string): KashValidationError {
  return new KashValidationError(`${label}: ${path} ${rule}.`, {
    code: 'SDK_VALIDATION',
    issues: [{ path, message: rule }],
  });
}

/** The caller's `Idempotency-Key`, else one chosen once for the whole call. */
export function chooseIdempotencyKey(label: string, callerKey: string | undefined): string {
  if (callerKey !== undefined) return callerKey;
  const generated = autoIdempotencyKey();
  if (generated === undefined) {
    throw new KashConfigurationError(
      `${label}: no random source is available to choose an Idempotency-Key. ` +
        'Pass idempotencyKey yourself.',
      { code: 'SDK_RANDOMNESS_UNAVAILABLE' }
    );
  }
  return generated;
}
