/**
 * `accounts` sub-client: an agent with no browser creates a Kash account and
 * manages its API keys with the account secret.
 *
 * None of these routes takes an API key, and the SDK never sends one to
 * them, whatever the client holds: the owner credential is the account
 * secret, sent in the body.
 *
 *   1. `signUp()` creates the account (`202`, `provisioning`).
 *   2. `issueKey()` issues its first API key, waiting while the account is
 *      created (usually within a minute; the wait allows 120 s).
 *   3. `recover()` revokes every active key and issues one, for a lost key.
 *   4. `revokeKey()` revokes one key.
 *   5. `rotateSecret()` replaces the account secret; keys are untouched.
 *
 * The secret and every issued key are kept out of the SDK's errors and hook
 * events: client-side checks name the field, never its value.
 */

import { z } from 'zod';

import { generateAccountSecret } from '../account-secret.js';
import {
  KashConfigurationError,
  KashConflictError,
  KashError,
  KashRateLimitError,
  KashTimeoutError,
  KashValidationError,
} from '../errors.js';
import {
  checkAccountSecret,
  checkNewAccountSecret,
  checkSignupName,
  checkTermsVersion,
  chooseIdempotencyKey,
  keyRequestPayload,
} from '../internal/account-checks.js';
import { pollTiming, type PollTiming } from '../internal/polling.js';
import {
  transportOverrides,
  validateUuid,
  type RequestOverrides,
} from '../internal/request-options.js';
import { recordWriteOutcome } from '../internal/request-outcome.js';
import { retryAfterDelayMs, sleepWithAbort } from '../internal/sleep.js';
import {
  CreateAccountResponseSchema,
  IssueAccountKeyResponseSchema,
  RecoverAccountKeyResponseSchema,
  ReplayedAccountKeyResponseSchema,
  RotateAccountSecretResponseSchema,
  type AccountSignupStatus,
  type IssuedAccountKey,
  type RecoveredAccountKey,
  type ReplayedAccountKey,
} from '../schemas/accounts.js';

import type { AccountKeyScope } from '../account-scopes.js';
import type { BaseUrlSource } from '../internal/config.js';
import type { HttpResult, KashHttpClient } from '../internal/http.js';

/** The body of {@link AccountsClient.signUp}. */
export type SignUpBody = {
  /**
   * The Kash Terms of Use version the agent's operator accepts. Always
   * yours: the SDK never fills it in, and never re-sends the current version
   * a `422 TERMS_VERSION_MISMATCH` names (`extensions.currentTermsVersion`).
   */
  readonly termsVersion: string;
  /**
   * The account secret, 43 base64url characters. Omit it and the SDK
   * generates one ({@link generateAccountSecret}); either way the result
   * returns the secret it sent. Generating it yourself and storing it first
   * means a lost answer never orphans the account.
   */
  readonly accountSecret?: string;
  /** An optional label for the sign-up, 1 to 80 characters with no control characters. */
  readonly name?: string;
};

/** The result of {@link AccountsClient.signUp}. Keep `accountSecret`: Kash never returns it. */
export type SignUpResult = {
  readonly signupId: string;
  readonly status: AccountSignupStatus;
  /** The secret sent: yours, or the one generated here. */
  readonly accountSecret: string;
  /** Repeat the call with this key and the same secret to get the same `signupId`. */
  readonly idempotencyKey: string;
  /** `true` when the API answered from an earlier sign-up with the same key and secret. */
  readonly idempotentReplay: boolean;
};

/** The body of {@link AccountsClient.issueKey} and {@link AccountsClient.recover}. */
export type AccountKeyRequest = {
  readonly accountSecret: string;
  /** A label for the key, 1 to 80 characters, shown when the account lists its keys. */
  readonly name: string;
  /**
   * 1 to `ACCOUNT_KEY_SCOPES.length` scopes, none repeated. Omit for
   * `AGENT_DEFAULT_KEY_SCOPES`. `withdrawals:write` (move the account's USDC
   * out) is issued only when named here. Anyone holding such a key can
   * withdraw up to the account's daily limit, so keep it as close as its
   * account secret. A key issued here has no IP allowlist.
   */
  readonly scopes?: readonly AccountKeyScope[];
  /**
   * Optional: the HTTPS URL this key's webhooks are delivered to, set once
   * now and never changed. With it the issued key carries `webhookSecret`,
   * the secret that signs its deliveries, returned once. A URL Kash would not
   * deliver to (not HTTPS, holding a username or password, or a private,
   * loopback or link-local address) is refused `400 WEBHOOK_URL_INVALID` and
   * nothing is issued. Part of the request: a retry must name the same URL.
   */
  readonly webhookUrl?: string;
};

/**
 * Options of the account-secret writes. `idempotencyKey` is optional: the SDK
 * chooses one per call, reuses it for every retry and every wait of that
 * call, and returns it. Pass the returned key to a later call to resume.
 */
export type AccountsWriteOptions = RequestOverrides & {
  /** Sent as `Idempotency-Key`. Up to 255 characters of `[A-Za-z0-9_\-:.]`. */
  readonly idempotencyKey?: string;
};

/** Why {@link AccountsClient.issueKey} is waiting. */
export type AccountKeyWaitEvent = {
  /** The request that was answered, from 1. */
  readonly attempt: number;
  /** `provisioning`: the account is not ready yet. `rate_limited`: the account's budget ran out. */
  readonly reason: 'provisioning' | 'rate_limited';
  /** How long the SDK waits before asking again. */
  readonly delayMs: number;
};

/** Options of {@link AccountsClient.issueKey}. */
export type IssueKeyOptions = AccountsWriteOptions & {
  /** Wait while the account is provisioning. Default `true`; `false` sends once. */
  readonly wait?: boolean;
  /** The longest the wait may take. Default 120 s. */
  readonly timeoutMs?: number;
  /**
   * The shortest pause between requests. Default 5 s. A longer `Retry-After`
   * from the API is honoured; the account's budget is 5 requests a minute.
   */
  readonly pollIntervalMs?: number;
  /** Called before each pause. */
  readonly onWait?: (event: AccountKeyWaitEvent) => void;
};

/**
 * What an issue answered. `issued` (`201`) carries the key, once. `replayed`
 * (`200`) is a retry the API answered from the first request: that request
 * issued the key, whose plaintext is not returned again. The SDK never
 * revokes it; revoke it with {@link AccountsClient.revokeKey} if you do not
 * hold it, then issue with a new `idempotencyKey`.
 */
export type AccountKeyIssueResult =
  | {
      readonly kind: 'issued';
      readonly key: IssuedAccountKey;
      readonly idempotencyKey: string;
    }
  | {
      readonly kind: 'replayed';
      readonly key: ReplayedAccountKey;
      readonly idempotencyKey: string;
    };

/** What a recovery answered; as {@link AccountKeyIssueResult}, the issued key with `revokedCount`. */
export type AccountKeyRecoverResult =
  | {
      readonly kind: 'issued';
      readonly key: RecoveredAccountKey;
      readonly idempotencyKey: string;
    }
  | {
      readonly kind: 'replayed';
      readonly key: ReplayedAccountKey;
      readonly idempotencyKey: string;
    };

/** The body of {@link AccountsClient.rotateSecret}. */
export type RotateSecretBody = {
  /** The current account secret. */
  readonly accountSecret: string;
  /**
   * The secret that replaces it, 43 base64url characters: make it with
   * {@link generateAccountSecret} and store it, with the `idempotencyKey`,
   * before the call, so a lost answer never locks you out: a retry with
   * both, within 24 hours, is answered as the first.
   */
  readonly newAccountSecret: string;
};

/** The result of {@link AccountsClient.rotateSecret}. Store `newAccountSecret`: from now it is the account secret. */
export type RotateSecretResult = {
  readonly signupId: string;
  readonly rotatedAt: string;
  /** The account secret from now on (the `newAccountSecret` you sent). */
  readonly newAccountSecret: string;
  /** Repeat the call with this key and both secrets to get the same answer (within 24 hours). */
  readonly idempotencyKey: string;
  /** `true` when the API answered from an earlier rotation with the same key and body. */
  readonly idempotentReplay: boolean;
};

/** What the client tells the sub-client about its credentials and how its base URL was chosen. */
export type AccountsClientContext = {
  readonly hasApiKey: boolean;
  readonly baseUrlSource: BaseUrlSource;
};

const ISSUE_DEFAULT_TIMEOUT_MS = 120_000;

/**
 * The default floor of the provisioning wait: the refill interval of the
 * account's issue budget (5 requests a minute, one every 12 s). Every
 * `409 ACCOUNT_PROVISIONING` is charged to that budget, so asking no faster
 * than it refills keeps the rest of it free, for a recovery among others,
 * whatever `Retry-After` an older API sends. Equal to the API's own
 * `Retry-After` for that answer (`account-provisioning-cadence.private.test.ts`).
 */
export const ISSUE_DEFAULT_POLL_INTERVAL_MS = 12_000;

/** A body the API answers with no content. */
const NoContentSchema = z.undefined();

const IssueAnswerSchema = z.union([
  IssueAccountKeyResponseSchema,
  ReplayedAccountKeyResponseSchema,
]);
const RecoverAnswerSchema = z.union([
  RecoverAccountKeyResponseSchema,
  ReplayedAccountKeyResponseSchema,
]);

export class AccountsClient {
  constructor(
    private readonly http: KashHttpClient,
    private readonly context: AccountsClientContext
  ) {}

  /**
   * `POST /v1/accounts`: create an agent account. Answers `202` with the
   * sign-up `provisioning`; the account is usually active within a minute.
   *
   * Sign-up creates a real account, so with no API key the client must name
   * its environment: pass `baseUrl` (`STAGING_BASE_URL` or
   * `PRODUCTION_BASE_URL`) or set `KASH_BASE_URL`. Otherwise this throws
   * `KashConfigurationError` (`SDK_BASE_URL_REQUIRED`) and sends nothing.
   *
   * @example
   * ```ts
   * const kash = new KashClient({ baseUrl: STAGING_BASE_URL });
   * const accountSecret = generateAccountSecret();
   * const idempotencyKey = crypto.randomUUID();
   * await store({ accountSecret, idempotencyKey }); // before sending
   * const signup = await kash.accounts.signUp(
   *   { termsVersion: acceptedTermsVersion, accountSecret },
   *   { idempotencyKey }
   * );
   * ```
   */
  async signUp(body: SignUpBody, opts: AccountsWriteOptions = {}): Promise<SignUpResult> {
    const label = 'accounts.signUp';
    if (!this.context.hasApiKey && this.context.baseUrlSource === 'default') {
      throw new KashConfigurationError(
        `${label}: Pass baseUrl (STAGING_BASE_URL or PRODUCTION_BASE_URL) or set ` +
          'KASH_BASE_URL: sign-up creates a real account.',
        { code: 'SDK_BASE_URL_REQUIRED' }
      );
    }
    checkTermsVersion(label, body.termsVersion);
    if (body.name !== undefined) checkSignupName(label, body.name);
    const accountSecret = body.accountSecret ?? generateAccountSecret();
    checkAccountSecret(label, accountSecret);
    const { idempotencyKey: callerKey, ...rest } = opts;
    const idempotencyKey = chooseIdempotencyKey(label, callerKey);
    const response = await this.http.request({
      withResponse: true,
      credentials: 'none',
      path: '/accounts',
      method: 'POST',
      schema: CreateAccountResponseSchema,
      body: {
        termsVersion: body.termsVersion,
        accountSecret,
        ...(body.name === undefined ? {} : { name: body.name }),
      },
      idempotencyKey,
      ...transportOverrides(rest),
    });
    return {
      signupId: response.data.data.signupId,
      status: response.data.data.status,
      accountSecret,
      idempotencyKey,
      idempotentReplay: response.data._meta.idempotent || response.idempotentReplay,
    };
  }

  /**
   * `POST /v1/accounts/{signupId}/keys`: issue an API key with the account
   * secret.
   *
   * With `wait` (the default) it asks again, with the same
   * `Idempotency-Key`, while the account answers `409 ACCOUNT_PROVISIONING`
   * (every `max(pollIntervalMs, Retry-After)`, 12 s by default, the pace at
   * which the account's budget of 5 a minute refills) and while its budget answers
   * `429` (every `Retry-After`). Any other refusal ends the call at once,
   * `ACCOUNT_PROVISIONING_FAILED`, `ACCOUNT_SIGNUP_NOT_FOUND` and
   * `ACCOUNT_API_SUSPENDED` included. Past `timeoutMs` it throws
   * `KashTimeoutError` (`SDK_POLL_TIMEOUT`): call again with the same
   * `idempotencyKey` to resume.
   *
   * @example
   * ```ts
   * const result = await kash.accounts.issueKey(signup.signupId, {
   *   accountSecret,
   *   name: 'trading agent',
   * });
   * if (result.kind === 'issued') await store(result.key.key);
   * ```
   */
  async issueKey(
    signupId: string,
    body: AccountKeyRequest,
    opts: IssueKeyOptions = {}
  ): Promise<AccountKeyIssueResult> {
    const label = 'accounts.issueKey';
    validateUuid(signupId, 'signupId');
    const payload = keyRequestPayload(label, body);
    const { idempotencyKey: callerKey, wait, timeoutMs, pollIntervalMs, onWait, ...rest } = opts;
    const timing = pollTiming(label, {
      timeoutMs: timeoutMs ?? ISSUE_DEFAULT_TIMEOUT_MS,
      pollIntervalMs: pollIntervalMs ?? ISSUE_DEFAULT_POLL_INTERVAL_MS,
    });
    const idempotencyKey = chooseIdempotencyKey(label, callerKey);
    const send = async (): Promise<AccountKeyIssueResult> => {
      const response = await this.http.request({
        withResponse: true,
        credentials: 'none',
        path: `/accounts/${signupId}/keys`,
        method: 'POST',
        schema: IssueAnswerSchema,
        answerHoldsSecret: true,
        body: payload,
        idempotencyKey,
        ...transportOverrides(rest),
      });
      return keyAnswer<IssuedAccountKey>(label, response, idempotencyKey);
    };
    if (wait === false) return send();
    return waitForKey(label, idempotencyKey, send, timing, {
      ...(onWait === undefined ? {} : { onWait }),
      ...(rest.signal === undefined ? {} : { signal: rest.signal }),
    });
  }

  /**
   * `POST /v1/accounts/{signupId}/recover`: revoke every active key of the
   * account and issue one, for an agent that lost its key. `revokedCount`
   * says how many it revoked. It does not wait: recover an active account.
   *
   * @example
   * ```ts
   * const result = await kash.accounts.recover(signupId, { accountSecret, name: 'recovered' });
   * if (result.kind === 'issued') await store(result.key.key);
   * ```
   */
  async recover(
    signupId: string,
    body: AccountKeyRequest,
    opts: AccountsWriteOptions = {}
  ): Promise<AccountKeyRecoverResult> {
    const label = 'accounts.recover';
    validateUuid(signupId, 'signupId');
    const payload = keyRequestPayload(label, body);
    const { idempotencyKey: callerKey, ...rest } = opts;
    const idempotencyKey = chooseIdempotencyKey(label, callerKey);
    const response = await this.http.request({
      withResponse: true,
      credentials: 'none',
      path: `/accounts/${signupId}/recover`,
      method: 'POST',
      schema: RecoverAnswerSchema,
      answerHoldsSecret: true,
      body: payload,
      idempotencyKey,
      ...transportOverrides(rest),
    });
    return keyAnswer<RecoveredAccountKey>(label, response, idempotencyKey);
  }

  /**
   * `POST /v1/accounts/{signupId}/keys/{keyId}/revoke`: revoke one key of the
   * account with the account secret. Resolves on `204`, also when the key was
   * already revoked. Another account's key, or no such key, is
   * `404 RESOURCE_NOT_FOUND`. The key stops authenticating within 60 seconds.
   *
   * @example
   * ```ts
   * await kash.accounts.revokeKey(signupId, keyId, { accountSecret });
   * ```
   */
  async revokeKey(
    signupId: string,
    keyId: string,
    body: { readonly accountSecret: string },
    opts: RequestOverrides = {}
  ): Promise<void> {
    const label = 'accounts.revokeKey';
    validateUuid(signupId, 'signupId');
    validateUuid(keyId, 'keyId');
    checkAccountSecret(label, body.accountSecret);
    await this.http.request({
      credentials: 'none',
      path: `/accounts/${signupId}/keys/${keyId}/revoke`,
      method: 'POST',
      schema: NoContentSchema,
      body: { accountSecret: body.accountSecret },
      ...transportOverrides(opts),
    });
  }

  /**
   * `POST /v1/accounts/{signupId}/secret/rotate`: replace the account secret
   * with a new one, effective at once. The account's keys are untouched
   * (recover revokes them; rotation does not). From the next request the old
   * secret answers `404 ACCOUNT_SIGNUP_NOT_FOUND` on every account-secret
   * route, and each rotation is a security event and a `security.event`
   * webhook to the account's keys.
   *
   * Retrying: once a rotation commits, the old secret no longer opens the
   * account, so a lost answer is recovered only by the same request. The API
   * replays the first answer for a request with the same `Idempotency-Key`,
   * the same old secret and the same new secret, within 24 hours of the
   * rotation. Store `newAccountSecret` and `idempotencyKey` before you call,
   * and retry with both. `400 ACCOUNT_SECRET_UNCHANGED`: the new secret is
   * the current one.
   *
   * @example
   * ```ts
   * const newAccountSecret = generateAccountSecret();
   * const idempotencyKey = crypto.randomUUID();
   * await store({ pendingSecret: newAccountSecret, idempotencyKey }); // before sending
   * await kash.accounts.rotateSecret(signupId, { accountSecret, newAccountSecret }, { idempotencyKey });
   * await store({ accountSecret: newAccountSecret });
   * ```
   */
  async rotateSecret(
    signupId: string,
    body: RotateSecretBody,
    opts: AccountsWriteOptions = {}
  ): Promise<RotateSecretResult> {
    const label = 'accounts.rotateSecret';
    validateUuid(signupId, 'signupId');
    checkAccountSecret(label, body.accountSecret);
    const { newAccountSecret } = body;
    checkNewAccountSecret(label, body.accountSecret, newAccountSecret);
    const { idempotencyKey: callerKey, ...rest } = opts;
    const idempotencyKey = chooseIdempotencyKey(label, callerKey);
    const response = await this.http.request({
      withResponse: true,
      credentials: 'none',
      path: `/accounts/${signupId}/secret/rotate`,
      method: 'POST',
      schema: RotateAccountSecretResponseSchema,
      body: { accountSecret: body.accountSecret, newAccountSecret },
      idempotencyKey,
      ...transportOverrides(rest),
    });
    return {
      signupId: response.data.data.signupId,
      rotatedAt: response.data.data.rotatedAt,
      newAccountSecret,
      idempotencyKey,
      idempotentReplay: response.data._meta.idempotent || response.idempotentReplay,
    };
  }
}

type KeyAnswer<I> = { readonly data: I } | { readonly data: ReplayedAccountKey };

/**
 * The kind follows the HTTP status, never the body alone: `201` issued a key
 * now, `200` is the stored answer to an earlier request. A body that does not
 * fit its status, or any other `2xx`, is not a result the SDK can report.
 */
function keyAnswer<I extends IssuedAccountKey>(
  label: string,
  response: HttpResult<KeyAnswer<I>>,
  idempotencyKey: string
):
  | { readonly kind: 'issued'; readonly key: I; readonly idempotencyKey: string }
  | {
      readonly kind: 'replayed';
      readonly key: ReplayedAccountKey;
      readonly idempotencyKey: string;
    } {
  const { data } = response.data;
  if (response.status === 201 && 'key' in data) {
    return { kind: 'issued', key: data, idempotencyKey };
  }
  if (response.status === 200 && !('key' in data)) {
    return { kind: 'replayed', key: data, idempotencyKey };
  }
  throw recordWriteOutcome(
    new KashValidationError(
      `${label}: the API answered HTTP ${response.status} with a body that does not fit it.`,
      { code: 'SDK_VALIDATION', statusCode: response.status }
    ),
    { idempotencyKey, unknown: true }
  );
}

/**
 * Send, and while the account is provisioning or its budget is spent, wait
 * and send again. Every attempt is the same request with the same key.
 */
async function waitForKey<R>(
  label: string,
  idempotencyKey: string,
  send: () => Promise<R>,
  timing: PollTiming,
  opts: { readonly onWait?: (event: AccountKeyWaitEvent) => void; readonly signal?: AbortSignal }
): Promise<R> {
  // One request of the wait that may have issued the key leaves the whole
  // wait's outcome unknown, whatever a later one answers.
  let unknown = false;
  const fail = (err: unknown): unknown =>
    KashError.isKashError(err) ? recordWriteOutcome(err, { idempotencyKey, unknown }) : err;
  // A monotonic clock: a wall-clock step (NTP, a suspended laptop) neither
  // ends the wait early nor stretches it.
  const startedAt = performance.now();
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await send();
    } catch (err) {
      unknown ||= KashError.isKashError(err) && err.outcomeUnknown;
      const pause = waitablePause(err, timing.pollIntervalMs);
      if (pause === undefined) throw fail(err);
      if (performance.now() - startedAt + pause.delayMs > timing.timeoutMs) {
        throw fail(
          new KashTimeoutError(
            `${label}: the key was not issued within ${timing.timeoutMs} ms (last answer ` +
              `${pause.refusal.code}). Retry with the same idempotencyKey to resume.`,
            { code: 'SDK_POLL_TIMEOUT', cause: pause.refusal }
          )
        );
      }
      opts.onWait?.({ attempt, reason: pause.reason, delayMs: pause.delayMs });
      try {
        await sleepWithAbort(pause.delayMs, opts.signal);
      } catch (aborted) {
        throw fail(aborted);
      }
    }
  }
}

/**
 * The pause before asking again, for the two refusals a wait outlasts, else
 * `undefined`. `409 ACCOUNT_PROVISIONING`: at least `pollIntervalMs`, longer
 * if `Retry-After` says so. `429`: its `Retry-After`, at least a second, or
 * `pollIntervalMs` without one.
 */
function waitablePause(
  err: unknown,
  pollIntervalMs: number
):
  | {
      readonly reason: AccountKeyWaitEvent['reason'];
      readonly delayMs: number;
      readonly refusal: KashError;
    }
  | undefined {
  if (err instanceof KashConflictError && err.code === 'ACCOUNT_PROVISIONING') {
    const retryAfterMs = retryAfterDelayMs(err) ?? 0;
    return {
      reason: 'provisioning',
      delayMs: Math.max(pollIntervalMs, retryAfterMs),
      refusal: err,
    };
  }
  if (err instanceof KashRateLimitError) {
    const delayMs = retryAfterDelayMs(err) ?? pollIntervalMs;
    return { reason: 'rate_limited', delayMs, refusal: err };
  }
  return undefined;
}
