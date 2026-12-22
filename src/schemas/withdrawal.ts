/**
 * Withdrawal schemas: the wire shapes for a user's own withdrawals,
 * `/v1/withdrawals`.
 *
 * A user key (an agent's, or a person's) quotes and requests a withdrawal of
 * its account's USDC to any address on a network the Kash app allows for
 * the account, and reads every withdrawal of the account, whichever channel
 * asked: the Kash app (`channel: 'app'`) or one of its API keys
 * (`channel: 'user_api'`). Quoting and requesting need `withdrawals:write`;
 * reading needs `portfolio:read`. Amounts are integer strings in USDC atomic
 * units (6 decimals), never numbers.
 */

import { z } from 'zod';

import { openEnum } from './_open-enum.js';
import { UsdcAtomicSchema } from './balance.js';
import { MetaSchema, PaginationSchema } from './envelope.js';
import {
  PartnerWithdrawalStatusSchema,
  WithdrawalAmountAtomicSchema,
  type PartnerWithdrawalStatus,
} from './partner-withdrawal.js';
import {
  appChannelFields,
  PartnerDestinationNetworkSchema,
  userApiChannelFields,
  userWithdrawalFields,
  WithdrawalFailureCodeSchema,
} from './webhook-event.js';

/**
 * Where a withdrawal is sent: a network a withdrawal may use (`solana`, or a
 * network reached through the bridge) and an address on it, a Solana wallet
 * or a `0x` address on an EVM network.
 */
export const WithdrawalDestinationSchema = z
  .object({
    network: PartnerDestinationNetworkSchema,
    address: z.string().min(1).max(128),
  })
  .strict();

export type WithdrawalDestination = z.infer<typeof WithdrawalDestinationSchema>;

/**
 * Body of {@link WithdrawalsClient.create}. The amount is what leaves the
 * balance: the network fee, and through the bridge its cost, come out of it.
 */
export const CreateWithdrawalBodySchema = z
  .object({
    amountAtomic: WithdrawalAmountAtomicSchema,
    destination: WithdrawalDestinationSchema,
  })
  .strict();

export type CreateWithdrawalBody = z.infer<typeof CreateWithdrawalBodySchema>;

/** Query of {@link WithdrawalsClient.quote}: the amount and the destination. */
export const WithdrawalQuoteParamsSchema = z
  .object({
    amountAtomic: WithdrawalAmountAtomicSchema,
    network: PartnerDestinationNetworkSchema,
    address: z.string().min(1).max(128),
  })
  .strict();

export type WithdrawalQuoteParams = z.infer<typeof WithdrawalQuoteParamsSchema>;

/**
 * How a withdrawal travels: `solana_transfer` to Solana, `relay_bridge` to
 * any other network. Open: a route added later parses as its string.
 */
export const WithdrawalRouteSchema = openEnum(['solana_transfer', 'relay_bridge']);

export type WithdrawalRoute = z.infer<typeof WithdrawalRouteSchema>;

/**
 * Where a withdrawal is: `pending` until Kash's worker claims it, then
 * `processing`, `confirming` (sent, awaiting the chain) and, through the
 * bridge, `bridging`; finally `completed`, `failed` or `cancelled`. Open: a
 * status added later parses as its string. Every channel's withdrawal moves
 * through the same statuses, so this is the partner channel's schema
 * (`PartnerWithdrawalStatusSchema`), the one definition.
 */
export const WithdrawalStatusSchema = PartnerWithdrawalStatusSchema;

export type WithdrawalStatus = PartnerWithdrawalStatus;

/**
 * The statuses a withdrawal ends in, on every channel. Any other status,
 * known or not, is waited on.
 */
export const FINAL_WITHDRAWAL_STATUSES: ReadonlySet<string> = new Set<WithdrawalStatus>([
  'completed',
  'failed',
  'cancelled',
]);

const timestampSchema = z.iso.datetime({ offset: true });

/** What every withdrawal resource reports beyond its webhook's common fields. */
const withdrawalStateFields = {
  route: WithdrawalRouteSchema,
  status: WithdrawalStatusSchema,
  /** The Solana transaction signature, once sent. */
  transactionHash: z.string().nullable(),
  /**
   * The transaction that delivered the USDC: through the bridge, the
   * transaction on the destination network, once known; on Solana, the same
   * transaction as `transactionHash`, once completed.
   */
  destinationTransactionHash: z.string().nullable(),
  /**
   * Why a failed or cancelled withdrawal ended; `null` otherwise.
   * `withdrawal_failed`: Kash did not send it. `bridge_refunded`: the bridge
   * failed and the USDC came back to the account's Solana wallet.
   * `bridge_failed`: the bridge failed and it did not.
   */
  errorCode: WithdrawalFailureCodeSchema.nullable(),
  errorMessage: z.string().nullable(),
  createdAt: timestampSchema,
  completedAt: timestampSchema.nullable(),
  failedAt: timestampSchema.nullable(),
};

/**
 * One withdrawal of the account: asked for in the Kash app
 * (`channel: 'app'`, `apiKeyPrefix` null) or by one of its API keys
 * (`channel: 'user_api'`, `apiKeyPrefix` that key's prefix, or null once
 * that key no longer exists).
 */
export const WithdrawalResourceSchema = z.discriminatedUnion('channel', [
  z.object({ ...userWithdrawalFields, ...appChannelFields, ...withdrawalStateFields }),
  z.object({ ...userWithdrawalFields, ...userApiChannelFields, ...withdrawalStateFields }),
]);

export type WithdrawalResource = z.infer<typeof WithdrawalResourceSchema>;

/**
 * Wire envelope for `POST /v1/withdrawals`: `202` for a new withdrawal, `200`
 * with `_meta.idempotent: true` for the one an earlier request with the same
 * `Idempotency-Key` made.
 */
export const CreateWithdrawalResponseSchema = z.object({
  data: WithdrawalResourceSchema,
  _meta: MetaSchema.extend({ idempotent: z.boolean() }),
});

export type CreateWithdrawalResponse = z.infer<typeof CreateWithdrawalResponseSchema>;

/** Wire envelope for `GET /v1/withdrawals/{withdrawalId}`. */
export const GetWithdrawalResponseSchema = z.object({
  data: WithdrawalResourceSchema,
  _meta: MetaSchema,
});

export type GetWithdrawalResponse = z.infer<typeof GetWithdrawalResponseSchema>;

/** Wire envelope for `GET /v1/withdrawals`: newest first, cursor-paginated. */
export const ListWithdrawalsResponseSchema = z.object({
  data: z.array(WithdrawalResourceSchema),
  pagination: PaginationSchema,
  _meta: MetaSchema,
});

export type ListWithdrawalsResponse = z.infer<typeof ListWithdrawalsResponseSchema>;

/**
 * What a withdrawal would do now. It writes nothing and binds nothing: the
 * create decides again, so a quote is advice, never a reservation.
 */
export const WithdrawalQuoteSchema = z.object({
  route: WithdrawalRouteSchema,
  /** The amount that would leave the balance. */
  amountAtomic: UsdcAtomicSchema,
  /**
   * The most the Solana network fee can take out of the amount; `null`, like
   * the two figures below, when the amount has no terms (see `refusal`).
   */
  maxNetworkFeeAtomic: UsdcAtomicSchema.nullable(),
  /** Through the bridge, the most its cost can take out of the amount; `'0'` on Solana. */
  maxBridgeCostAtomic: UsdcAtomicSchema.nullable(),
  /** The least that would arrive at the destination. */
  minimumDeliveredAtomic: UsdcAtomicSchema.nullable(),
  /** The USDC available to withdraw now: on chain, less what unfinished withdrawals hold. */
  availableAtomic: UsdcAtomicSchema,
  /** What can still be withdrawn in the rolling 24 hours. */
  dailyRemainingAtomic: UsdcAtomicSchema,
  /** The networks this account may withdraw to now. */
  networks: z.array(PartnerDestinationNetworkSchema),
  /**
   * The refusal `create` would meet now, as its error `code` and `detail`;
   * `null` when it would be accepted. Branch on `code` as on a thrown
   * error's (`KASH_ERROR_CODE`).
   */
  refusal: z.object({ code: z.string().min(1), detail: z.string() }).nullable(),
});

export type WithdrawalQuote = z.infer<typeof WithdrawalQuoteSchema>;

/** Wire envelope for `GET /v1/withdrawals/quote`. */
export const WithdrawalQuoteResponseSchema = z.object({
  data: WithdrawalQuoteSchema,
  _meta: MetaSchema,
});

export type WithdrawalQuoteResponse = z.infer<typeof WithdrawalQuoteResponseSchema>;
