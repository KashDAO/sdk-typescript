/**
 * Deposit schemas: the wire shapes for `/v1/deposits`, the account's direct
 * USDC deposits on Solana.
 *
 * Kash records a deposit when the account asks: `GET /v1/balance` and
 * `GET /v1/deposits` read the account's own Solana history, at most once per
 * 30 seconds, and record each finalised inbound USDC transfer. A deposit
 * therefore appears here once it is finalised and the account has asked,
 * normally within about 45 seconds of the transfer. Card and bank deposits
 * are in the Kash app, not here. Needs `portfolio:read`.
 */

import { z } from 'zod';

import { UsdcAtomicSchema } from './balance.js';
import { MetaSchema, PaginationSchema } from './envelope.js';

const timestampSchema = z.iso.datetime({ offset: true });

/** One recorded direct deposit of USDC into the account's Solana wallet. */
export const DepositResourceSchema = z.object({
  depositId: z.guid(),
  /** The chain the deposit arrived on: `solana`. */
  chain: z.string().min(1),
  /** The Solana transaction signature that carried it. */
  signature: z.string().min(1),
  /** The wallet whose USDC went down in that transaction. */
  senderAddress: z.string().min(1),
  /** `USDC`. */
  asset: z.string().min(1),
  /** USDC received, in atomic units (6 decimals). */
  amountAtomic: UsdcAtomicSchema,
  /** When the transaction was finalised on chain. */
  blockTime: timestampSchema,
  /** When Kash recorded the deposit. */
  detectedAt: timestampSchema,
});

export type DepositResource = z.infer<typeof DepositResourceSchema>;

/**
 * `_meta` of a deposit list: `depositsCheckedAt`, when Kash last read the
 * account's history, `null` before the first read, so an empty list is not
 * yet a statement that nothing arrived.
 */
export const DepositsMetaSchema = MetaSchema.extend({
  depositsCheckedAt: timestampSchema.nullable(),
});

/** Wire envelope for `GET /v1/deposits`: newest first, cursor-paginated. */
export const ListDepositsResponseSchema = z.object({
  data: z.array(DepositResourceSchema),
  pagination: PaginationSchema,
  _meta: DepositsMetaSchema,
});

export type ListDepositsResponse = z.infer<typeof ListDepositsResponseSchema>;

/** Wire envelope for `GET /v1/deposits/{depositId}`. */
export const GetDepositResponseSchema = z.object({
  data: DepositResourceSchema,
  _meta: MetaSchema,
});

export type GetDepositResponse = z.infer<typeof GetDepositResponseSchema>;
