/**
 * `@kashdao/sdk/accounts`: the types, schemas, scopes and secret helpers of
 * agent accounts and the self-service account surface. The methods are on the
 * client as always, as `kash.accounts` (sign up, then issue, recover and
 * revoke keys and rotate the secret with the account secret), `kash.account` (the acting account,
 * its keys and its security events) and `kash.apiKeys` (a key revoking
 * itself).
 *
 * Import from here to generate or check an account secret
 * ({@link generateAccountSecret}, {@link ACCOUNT_SECRET_PATTERN}), to choose a
 * key's scopes ({@link ACCOUNT_KEY_SCOPES}, {@link AGENT_DEFAULT_KEY_SCOPES}),
 * to name a method's argument or result, or to validate an account resource
 * yourself. The client already validates every response. Served from its own
 * entry so the root and `@kashdao/sdk/schemas` entries do not grow.
 *
 * `AccountsClient` and `ApiKeysClient` are exported as types only: the client
 * constructs both, and a class copied into this entry's bundle would never
 * match an instance from the root's under `instanceof`. For the same reason
 * the `KashConfigurationError` that {@link generateAccountSecret} throws on a
 * host with no cryptographic random source (`SDK_RANDOMNESS_UNAVAILABLE`) is
 * this entry's copy: recognise it with `KashError.isKashError` and its `code`,
 * which answer for an error thrown by any entry or copy of the SDK.
 *
 * @module @kashdao/sdk/accounts
 */

export { ACCOUNT_SECRET_PATTERN, generateAccountSecret } from './account-secret.js';
export {
  ACCOUNT_KEY_SCOPES,
  AGENT_DEFAULT_KEY_SCOPES,
  type AccountKeyScope,
} from './account-scopes.js';
export type { ListAccountParams } from './clients/account.js';
export type {
  AccountKeyIssueResult,
  AccountKeyRecoverResult,
  AccountKeyRequest,
  AccountKeyWaitEvent,
  AccountsClient,
  AccountsWriteOptions,
  IssueKeyOptions,
  RotateSecretBody,
  RotateSecretResult,
  SignUpBody,
  SignUpResult,
} from './clients/accounts.js';
export type { ApiKeysClient } from './clients/api-keys.js';
export {
  AccountKeySchema,
  AccountOperatedBySchema,
  AccountResourceSchema,
  AccountSecurityEventActionSchema,
  AccountSecurityEventSchema,
  GetAccountResponseSchema,
  ListAccountKeysResponseSchema,
  ListAccountSecurityEventsResponseSchema,
  type AccountKey,
  type AccountOperatedBy,
  type AccountResource,
  type AccountSecurityEvent,
  type AccountSecurityEventAction,
  type GetAccountResponse,
  type ListAccountKeysResponse,
  type ListAccountSecurityEventsResponse,
} from './schemas/account.js';
export {
  AccountSecretRotationSchema,
  AccountSignupSchema,
  AccountSignupStatusSchema,
  CreateAccountResponseSchema,
  IssueAccountKeyResponseSchema,
  IssuedAccountKeySchema,
  RecoverAccountKeyResponseSchema,
  RecoveredAccountKeySchema,
  ReplayedAccountKeyResponseSchema,
  ReplayedAccountKeySchema,
  ReplayedAccountKeyStatusSchema,
  RotateAccountSecretResponseSchema,
  type AccountSecretRotation,
  type AccountSignup,
  type AccountSignupStatus,
  type CreateAccountResponse,
  type IssuedAccountKey,
  type RecoveredAccountKey,
  type ReplayedAccountKey,
  type RotateAccountSecretResponse,
} from './schemas/accounts.js';
