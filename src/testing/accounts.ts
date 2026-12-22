/**
 * The mock client's `accounts`: its override handlers and their defaults.
 * Re-exported by name from `./index.ts`, which is the `@kashdao/sdk/testing`
 * surface; `createMockKashClient` builds it with {@link createMockAccounts}.
 *
 * The methods run the real client's client-side checks (the shared
 * `account-checks` module), so a test that passes a malformed secret, name,
 * scope list or id is refused as it would be live. The real client's
 * base-URL guard on `signUp` is not mirrored: the mock has no base URL.
 */

import { AGENT_DEFAULT_KEY_SCOPES } from '../account-scopes.js';
import { generateAccountSecret } from '../account-secret.js';
import { ISSUE_DEFAULT_POLL_INTERVAL_MS } from '../clients/accounts.js';
import {
  checkAccountSecret,
  checkNewAccountSecret,
  checkSignupName,
  checkTermsVersion,
  chooseIdempotencyKey,
  keyRequestPayload,
} from '../internal/account-checks.js';
import { pollTiming } from '../internal/polling.js';
import { validateUuid } from '../internal/request-options.js';

import { DEFAULT_ACCOUNT_SIGNUP, DEFAULT_ISSUED_ACCOUNT_KEY } from './fixtures.js';
import { checkOptions } from './mock-support.js';

import type {
  AccountKeyIssueResult,
  AccountKeyRecoverResult,
  AccountKeyRequest,
  AccountsClient,
  AccountsWriteOptions,
  IssueKeyOptions,
  RotateSecretBody,
  RotateSecretResult,
  SignUpBody,
  SignUpResult,
} from '../clients/accounts.js';
import type { RequestOverrides } from '../internal/request-options.js';

/**
 * The accounts handlers. Each receives the checked body, with the secret and
 * `Idempotency-Key` the real client would send (the caller's, or generated).
 */
export type MockAccountsOverrides = {
  readonly signUp?: (
    body: SignUpBody & { readonly accountSecret: string },
    opts: AccountsWriteOptions & { readonly idempotencyKey: string }
  ) => SignUpResult | Promise<SignUpResult>;
  readonly issueKey?: (
    signupId: string,
    body: AccountKeyRequest,
    opts: IssueKeyOptions & { readonly idempotencyKey: string }
  ) => AccountKeyIssueResult | Promise<AccountKeyIssueResult>;
  readonly recover?: (
    signupId: string,
    body: AccountKeyRequest,
    opts: AccountsWriteOptions & { readonly idempotencyKey: string }
  ) => AccountKeyRecoverResult | Promise<AccountKeyRecoverResult>;
  readonly rotateSecret?: (
    signupId: string,
    body: RotateSecretBody,
    opts: AccountsWriteOptions & { readonly idempotencyKey: string }
  ) => RotateSecretResult | Promise<RotateSecretResult>;
  /** Resolves by default; a handler that throws stands in for a refusal. */
  readonly revokeKey?: (
    signupId: string,
    keyId: string,
    body: { readonly accountSecret: string },
    opts?: RequestOverrides
  ) => void | Promise<void>;
};

/** The mock's `accounts`: the real methods, picked by name. */
export type MockAccounts = Pick<
  AccountsClient,
  'signUp' | 'issueKey' | 'recover' | 'revokeKey' | 'rotateSecret'
>;

/** Build the mock's `accounts`. */
export function createMockAccounts(ac: MockAccountsOverrides): MockAccounts {
  return {
    signUp: async (body: SignUpBody, opts: AccountsWriteOptions = {}) => {
      const label = 'accounts.signUp';
      checkTermsVersion(label, body.termsVersion);
      if (body.name !== undefined) checkSignupName(label, body.name);
      const accountSecret = body.accountSecret ?? generateAccountSecret();
      checkAccountSecret(label, accountSecret);
      checkOptions(opts);
      const idempotencyKey = chooseIdempotencyKey(label, opts.idempotencyKey);
      if (ac.signUp) return ac.signUp({ ...body, accountSecret }, { ...opts, idempotencyKey });
      return { ...DEFAULT_ACCOUNT_SIGNUP, accountSecret, idempotencyKey, idempotentReplay: false };
    },
    issueKey: async (signupId: string, body: AccountKeyRequest, opts: IssueKeyOptions = {}) => {
      const label = 'accounts.issueKey';
      validateUuid(signupId, 'signupId');
      keyRequestPayload(label, body);
      checkOptions(opts);
      pollTiming(label, {
        timeoutMs: opts.timeoutMs ?? 120_000,
        pollIntervalMs: opts.pollIntervalMs ?? ISSUE_DEFAULT_POLL_INTERVAL_MS,
      });
      const idempotencyKey = chooseIdempotencyKey(label, opts.idempotencyKey);
      if (ac.issueKey) return ac.issueKey(signupId, body, { ...opts, idempotencyKey });
      return { kind: 'issued', key: defaultKey(body), idempotencyKey };
    },
    recover: async (signupId: string, body: AccountKeyRequest, opts: AccountsWriteOptions = {}) => {
      const label = 'accounts.recover';
      validateUuid(signupId, 'signupId');
      keyRequestPayload(label, body);
      checkOptions(opts);
      const idempotencyKey = chooseIdempotencyKey(label, opts.idempotencyKey);
      if (ac.recover) return ac.recover(signupId, body, { ...opts, idempotencyKey });
      return { kind: 'issued', key: { ...defaultKey(body), revokedCount: 1 }, idempotencyKey };
    },
    revokeKey: async (
      signupId: string,
      keyId: string,
      body: { readonly accountSecret: string },
      opts?: RequestOverrides
    ) => {
      validateUuid(signupId, 'signupId');
      validateUuid(keyId, 'keyId');
      checkAccountSecret('accounts.revokeKey', body.accountSecret);
      if (ac.revokeKey) await ac.revokeKey(signupId, keyId, body, opts);
    },
    rotateSecret: async (
      signupId: string,
      body: RotateSecretBody,
      opts: AccountsWriteOptions = {}
    ) => {
      const label = 'accounts.rotateSecret';
      validateUuid(signupId, 'signupId');
      checkAccountSecret(label, body.accountSecret);
      const { newAccountSecret } = body;
      checkNewAccountSecret(label, body.accountSecret, newAccountSecret);
      checkOptions(opts);
      const idempotencyKey = chooseIdempotencyKey(label, opts.idempotencyKey);
      if (ac.rotateSecret) {
        return ac.rotateSecret(signupId, body, { ...opts, idempotencyKey });
      }
      return {
        signupId,
        rotatedAt: DEFAULT_ISSUED_ACCOUNT_KEY.createdAt,
        newAccountSecret,
        idempotencyKey,
        idempotentReplay: false,
      };
    },
  };
}

function defaultKey(body: AccountKeyRequest): typeof DEFAULT_ISSUED_ACCOUNT_KEY {
  return {
    ...DEFAULT_ISSUED_ACCOUNT_KEY,
    name: body.name,
    scopes: [...(body.scopes ?? AGENT_DEFAULT_KEY_SCOPES)],
  };
}
