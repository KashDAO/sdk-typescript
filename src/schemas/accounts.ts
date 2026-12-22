/**
 * Agent accounts: `POST /v1/accounts` and the routes that act with the
 * account secret (`/v1/accounts/{signupId}/keys`, `/recover`,
 * `/keys/{keyId}/revoke`, `/secret/rotate`). These routes take no API key.
 *
 * The key shapes are not strict: a field the API adds never fails a response
 * that carries a live key, which would lose the key.
 */

import { z } from 'zod';

import { openEnum } from './_open-enum.js';
import { MetaSchema } from './envelope.js';

/** `provisioning` until the account is ready, then `active`; `provisioning_failed` if it never will be. Open. */
export const AccountSignupStatusSchema = openEnum([
  'provisioning',
  'active',
  'provisioning_failed',
]);

export type AccountSignupStatus = z.infer<typeof AccountSignupStatusSchema>;

const WriteMetaSchema = MetaSchema.extend({ idempotent: z.boolean() });

/** The `202` of `POST /v1/accounts`. */
export const AccountSignupSchema = z.object({
  /** Named with the account secret on every route that issues, recovers or revokes a key. */
  signupId: z.guid(),
  status: AccountSignupStatusSchema,
});

export type AccountSignup = z.infer<typeof AccountSignupSchema>;

export const CreateAccountResponseSchema = z.object({
  data: AccountSignupSchema,
  _meta: WriteMetaSchema,
});

export type CreateAccountResponse = z.infer<typeof CreateAccountResponseSchema>;

/** A key issued with the account secret. `key` is returned once, in this answer only: store it now. */
export const IssuedAccountKeySchema = z.object({
  id: z.guid(),
  key: z.string().min(1),
  /** The first characters of the key, enough to recognise it. */
  prefix: z.string(),
  name: z.string(),
  scopes: z.array(z.string()),
  /** `free` for every key issued this way. */
  tier: z.string(),
  createdAt: z.iso.datetime(),
  /**
   * Present only when the request named a `webhookUrl`: the secret that signs
   * this key's webhook deliveries (`whsec_` and 43 base64url characters).
   * Returned once, in this answer only, beside the key: store it with your
   * webhook receiver now.
   */
  webhookSecret: z.string().min(1).optional(),
});

export type IssuedAccountKey = z.infer<typeof IssuedAccountKeySchema>;

/** A key issued by a recovery, with how many active keys the recovery revoked. */
export const RecoveredAccountKeySchema = IssuedAccountKeySchema.extend({
  revokedCount: z.number().int().nonnegative(),
});

export type RecoveredAccountKey = z.infer<typeof RecoveredAccountKeySchema>;

/** The first key's current status: it may have been revoked since. Open. */
export const ReplayedAccountKeyStatusSchema = openEnum(['active', 'revoked']);

/**
 * A retry answered from the first request (`200`): the key that request
 * issued, never the key itself.
 */
export const ReplayedAccountKeySchema = z.object({
  id: z.guid(),
  prefix: z.string(),
  status: ReplayedAccountKeyStatusSchema,
  createdAt: z.iso.datetime(),
});

export type ReplayedAccountKey = z.infer<typeof ReplayedAccountKeySchema>;

export const IssueAccountKeyResponseSchema = z.object({
  data: IssuedAccountKeySchema,
  _meta: WriteMetaSchema,
});

export const RecoverAccountKeyResponseSchema = z.object({
  data: RecoveredAccountKeySchema,
  _meta: WriteMetaSchema,
});

export const ReplayedAccountKeyResponseSchema = z.object({
  data: ReplayedAccountKeySchema,
  _meta: WriteMetaSchema,
});

/**
 * The `200` of `POST /v1/accounts/{signupId}/secret/rotate`: the account
 * secret was replaced. A retry of the same rotation answers the same
 * `rotatedAt`.
 */
export const AccountSecretRotationSchema = z.object({
  signupId: z.guid(),
  rotatedAt: z.iso.datetime(),
});

export type AccountSecretRotation = z.infer<typeof AccountSecretRotationSchema>;

export const RotateAccountSecretResponseSchema = z.object({
  data: AccountSecretRotationSchema,
  _meta: WriteMetaSchema,
});

export type RotateAccountSecretResponse = z.infer<typeof RotateAccountSecretResponseSchema>;
