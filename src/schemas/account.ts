/**
 * Account-scoped endpoints: `GET /v1/account/usage` (the per-key telemetry
 * summary the webapp Settings page renders inline, DX7) and the account's
 * self-service reads, `GET /v1/account`, `/v1/account/keys` and
 * `/v1/account/security-events`.
 */

import { z } from 'zod';

import { openEnum } from './_open-enum.js';
import { MetaSchema, PaginationSchema } from './envelope.js';

const tradeWindowSchema = z.object({
  total: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  /** Completed / total. `null` when `total === 0` (no division by zero in JSON). */
  successRate: z.number().min(0).max(1).nullable(),
});

const tradeWindowWithLatencySchema = tradeWindowSchema.extend({
  latencyMs: z.object({
    p50: z.number().int().nullable(),
    p99: z.number().int().nullable(),
  }),
});

export const AccountUsageSchema = z.object({
  apiKeyId: z.guid(),
  /** Server timestamp at query time. */
  generatedAt: z.iso.datetime(),
  trades: z.object({
    '24h': tradeWindowWithLatencySchema,
    '7d': tradeWindowSchema,
    '30d': tradeWindowSchema,
  }),
  webhooks: z.object({
    '7d': z.object({
      emitted: z.number().int().nonnegative(),
      delivered: z.number().int().nonnegative(),
      failed: z.number().int().nonnegative(),
      successRate: z.number().min(0).max(1).nullable(),
    }),
  }),
  auth: z.object({
    '24h': z.object({
      failures: z.number().int().nonnegative(),
      rateLimitRejections: z.number().int().nonnegative(),
    }),
  }),
});

export type AccountUsage = z.infer<typeof AccountUsageSchema>;

export const AccountUsageResponseSchema = z.object({
  data: AccountUsageSchema,
  _meta: MetaSchema,
});

export type AccountUsageResponse = z.infer<typeof AccountUsageResponseSchema>;

// ── Account self-service reads ─────────────────────────────────────────

/** Who operates the account: `agent` for one created through the API, `human` for one created in the Kash app. Open. */
export const AccountOperatedBySchema = openEnum(['human', 'agent']);

export type AccountOperatedBy = z.infer<typeof AccountOperatedBySchema>;

/** `GET /v1/account`: the calling key's own account. */
export const AccountResourceSchema = z.object({
  /** The account's user id. */
  id: z.guid(),
  createdAt: z.iso.datetime(),
  operatedBy: AccountOperatedBySchema,
  /** The account's Solana wallet, where you send its USDC. `null` until the wallet is provisioned. */
  depositAddress: z.string().nullable(),
  /** The wallet's USDC token account. `null` until the wallet is provisioned. */
  usdcTokenAccount: z.string().nullable(),
  /** ISO 3166-1 alpha-2 country recorded when the account was created. */
  registrationCountry: z.string().nullable(),
});

export type AccountResource = z.infer<typeof AccountResourceSchema>;

export const GetAccountResponseSchema = z.object({
  data: AccountResourceSchema,
  _meta: MetaSchema,
});

export type GetAccountResponse = z.infer<typeof GetAccountResponseSchema>;

/** One of the account's own API keys. Never the key itself, its hash or a webhook secret. */
export const AccountKeySchema = z.object({
  id: z.guid(),
  name: z.string(),
  /** The first characters of the key, enough to recognise it. */
  prefix: z.string(),
  scopes: z.array(z.string()),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime().nullable(),
  /** `null` while the key is active. */
  revokedAt: z.iso.datetime().nullable(),
});

export type AccountKey = z.infer<typeof AccountKeySchema>;

export const ListAccountKeysResponseSchema = z.object({
  data: z.array(AccountKeySchema),
  pagination: PaginationSchema,
  _meta: MetaSchema,
});

export type ListAccountKeysResponse = z.infer<typeof ListAccountKeysResponseSchema>;

/**
 * What happened: a key was created, revoked, recovered or updated, or its
 * webhook secret rotated; the account secret was rotated
 * (`account_secret_rotated`, no key); or a key requested a withdrawal
 * (`withdrawal_requested`). Open: an action this SDK version does not know
 * still parses.
 */
export const AccountSecurityEventActionSchema = openEnum([
  'created',
  'revoked',
  'recovered',
  'updated',
  'webhook_secret_rotated',
  'account_secret_rotated',
  'withdrawal_requested',
]);

export type AccountSecurityEventAction = z.infer<typeof AccountSecurityEventActionSchema>;

/** One change to the account's keys or its account secret, or a withdrawal a key requested, from the key audit log. */
export const AccountSecurityEventSchema = z.object({
  id: z.guid(),
  action: AccountSecurityEventActionSchema,
  occurredAt: z.iso.datetime(),
  /** The account's key the event is about; `null` once that key no longer exists. */
  keyId: z.guid().nullable(),
  keyPrefix: z.string().nullable(),
  /** Where the change was made: `webapp_settings` (the Kash app), `public_api` (this API) or `kash-admin` (Kash support). */
  source: z.string().nullable(),
});

export type AccountSecurityEvent = z.infer<typeof AccountSecurityEventSchema>;

export const ListAccountSecurityEventsResponseSchema = z.object({
  data: z.array(AccountSecurityEventSchema),
  pagination: PaginationSchema,
  _meta: MetaSchema,
});

export type ListAccountSecurityEventsResponse = z.infer<
  typeof ListAccountSecurityEventsResponseSchema
>;
