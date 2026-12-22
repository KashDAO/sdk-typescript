/**
 * `@kashdao/sdk/money`: the types and schemas of a user key's own money
 * movements, its withdrawals (`kash.withdrawals`) and its direct USDC
 * deposits (`kash.deposits`). The methods are on the client as always; import
 * from here to name a method's argument or result, or to validate a
 * withdrawal or deposit resource yourself. The client already validates every
 * response. Served from its own entry so the root and `@kashdao/sdk/schemas`
 * entries do not grow.
 *
 * `WithdrawalsClient` and `DepositsClient` are exported as types only: the
 * client constructs both, and a class copied into this entry's bundle would
 * never match an instance from the root's under `instanceof`.
 *
 * @module @kashdao/sdk/money
 */

export type {
  CreateWithdrawalOptions,
  ListWithdrawalsParams,
  WaitForUserWithdrawalOptions,
  WithdrawalCreateResult,
  WithdrawalsClient,
} from './clients/withdrawals.js';
export type {
  DepositsClient,
  DepositWaitResult,
  ListDepositsParams,
  WaitForDepositOptions,
} from './clients/deposits.js';
export { DEPOSIT_READ_WINDOW_MS, DEPOSITS_PAGE_MAX } from './clients/deposits.js';
export {
  CreateWithdrawalBodySchema,
  CreateWithdrawalResponseSchema,
  FINAL_WITHDRAWAL_STATUSES,
  GetWithdrawalResponseSchema,
  ListWithdrawalsResponseSchema,
  WithdrawalDestinationSchema,
  WithdrawalQuoteParamsSchema,
  WithdrawalQuoteResponseSchema,
  WithdrawalQuoteSchema,
  WithdrawalResourceSchema,
  WithdrawalRouteSchema,
  WithdrawalStatusSchema,
  type CreateWithdrawalBody,
  type CreateWithdrawalResponse,
  type GetWithdrawalResponse,
  type ListWithdrawalsResponse,
  type WithdrawalDestination,
  type WithdrawalQuote,
  type WithdrawalQuoteParams,
  type WithdrawalQuoteResponse,
  type WithdrawalResource,
  type WithdrawalRoute,
  type WithdrawalStatus,
} from './schemas/withdrawal.js';
export {
  DepositResourceSchema,
  DepositsMetaSchema,
  GetDepositResponseSchema,
  ListDepositsResponseSchema,
  type DepositResource,
  type GetDepositResponse,
  type ListDepositsResponse,
} from './schemas/deposit.js';
