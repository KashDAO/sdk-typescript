/**
 * The scopes and limits of a key issued with the account secret. Kept apart
 * from the response schemas so the client-side checks and the testing mock
 * read them without building any Zod schema.
 */

import type { OpenEnum } from './schemas/_open-enum.js';

/**
 * Every scope a key issued with the account secret may hold: the catalogue
 * less the partner-only and operator-only scopes.
 */
export const ACCOUNT_KEY_SCOPES = Object.freeze([
  'markets:read',
  'markets:quote',
  'portfolio:read',
  'trades:read',
  'trades:write',
  'webhooks:manage',
  'auth:manage',
  'markets:write',
  'withdrawals:write',
  'social:read',
  'social:write',
  'messages:read',
  'messages:write',
  'messages:transfer',
] as const);

/** A scope for a key issued with the account secret. Open: a scope the API adds later is sent as given. */
export type AccountKeyScope = OpenEnum<(typeof ACCOUNT_KEY_SCOPES)[number]>;

/**
 * The scopes of a key issued without `scopes`, in the API's order: read
 * markets and quote, read the portfolio, read and place trades, manage
 * webhooks. `markets:write`, `auth:manage` and `withdrawals:write` are issued
 * only when asked for; `withdrawals:write` (quote and request withdrawals of
 * the account's USDC) and the `social:*` and `messages:*` scopes are never
 * default scopes.
 */
export const AGENT_DEFAULT_KEY_SCOPES: readonly AccountKeyScope[] = Object.freeze([
  'markets:read',
  'markets:quote',
  'portfolio:read',
  'trades:read',
  'trades:write',
  'webhooks:manage',
]);

/**
 * The most scopes one key may be issued with: every scope a user key may
 * hold, once each. Derived, as the API derives it, so a scope added to
 * {@link ACCOUNT_KEY_SCOPES} can be requested without a second edit.
 */
export const ACCOUNT_KEY_MAX_SCOPES = ACCOUNT_KEY_SCOPES.length;

/** The longest account or key name the API takes. */
export const ACCOUNT_NAME_MAX_LENGTH = 80;
