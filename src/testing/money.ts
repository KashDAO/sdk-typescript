/**
 * The mock client's `withdrawals` and `deposits`: their override handlers
 * and their defaults. Re-exported by name from `./index.ts`, which is the
 * `@kashdao/sdk/testing` surface; `createMockKashClient` builds them with
 * {@link createMockWithdrawals} and {@link createMockDeposits}.
 *
 * The methods run the real client's client-side checks (the body and query
 * schemas, ids, page limits, poll timing), so a test that passes a malformed
 * amount, address or id is refused as it would be live.
 */

import { depositsListQuery, depositWaitPlan } from '../clients/deposits.js';
import { chooseIdempotencyKey } from '../internal/account-checks.js';
import { pollTiming } from '../internal/polling.js';
import { parseRequestBody } from '../internal/request-body.js';
import { pageLimit, validateUuid } from '../internal/request-options.js';
import {
  CreateWithdrawalBodySchema,
  WithdrawalQuoteParamsSchema,
  type CreateWithdrawalBody,
  type WithdrawalQuote,
  type WithdrawalQuoteParams,
  type WithdrawalResource,
} from '../schemas/withdrawal.js';

import { checkOptions, toMockPage, type MockListResult } from './mock-support.js';

import type {
  DepositsClient,
  DepositWaitResult,
  ListDepositsParams,
  WaitForDepositOptions,
} from '../clients/deposits.js';
import type {
  CreateWithdrawalOptions,
  ListWithdrawalsParams,
  WaitForUserWithdrawalOptions,
  WithdrawalCreateResult,
  WithdrawalsClient,
} from '../clients/withdrawals.js';
import type { RequestOverrides } from '../internal/request-options.js';
import type { DepositResource } from '../schemas/deposit.js';

const ISO_FIXED = '2026-04-30T12:00:00.000Z';
const WITHDRAWAL_ID = '00000000-0000-4000-8000-0000000000e1';
const DEPOSIT_ID = '00000000-0000-4000-8000-0000000000e2';
const SOLANA_ADDRESS = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';

/** The default withdrawal: 5 USDC to a Solana address, asked for by an API key, pending. */
const DEFAULT_WITHDRAWAL: WithdrawalResource = {
  withdrawalId: WITHDRAWAL_ID,
  channel: 'user_api',
  apiKeyPrefix: 'kash_test_Ab12',
  amountAtomic: '5000000',
  deliveredAmountAtomic: null,
  minimumDeliveredAtomic: null,
  destination: { network: 'solana', address: SOLANA_ADDRESS },
  route: 'solana_transfer',
  status: 'pending',
  transactionHash: null,
  destinationTransactionHash: null,
  errorCode: null,
  errorMessage: null,
  createdAt: ISO_FIXED,
  completedAt: null,
  failedAt: null,
};

/** The default deposit: 10 USDC on Solana. */
const DEFAULT_DEPOSIT: DepositResource = {
  depositId: DEPOSIT_ID,
  chain: 'solana',
  signature:
    '5h1QxQ5vN3w3pDrCYCMWgxqbRKZCMsPzVTJgUuEDmnA8a3ZtYTZxN1v6Ww9c3x8gYV7fCZn6a7S2p3Wd8yN4qXbE',
  senderAddress: SOLANA_ADDRESS,
  asset: 'USDC',
  amountAtomic: '10000000',
  blockTime: ISO_FIXED,
  detectedAt: ISO_FIXED,
};

/** Each handler receives the checked arguments; `create` the key the real client would send. */
export type MockWithdrawalsOverrides = {
  readonly quote?: (params: WithdrawalQuoteParams) => WithdrawalQuote | Promise<WithdrawalQuote>;
  readonly create?: (
    body: CreateWithdrawalBody,
    opts: CreateWithdrawalOptions & { readonly idempotencyKey: string }
  ) => WithdrawalCreateResult | Promise<WithdrawalCreateResult>;
  readonly list?: (params?: ListWithdrawalsParams) => MockListResult<WithdrawalResource>;
  readonly get?: (withdrawalId: string) => WithdrawalResource | Promise<WithdrawalResource>;
  readonly waitFor?: (
    withdrawalId: string,
    opts?: WaitForUserWithdrawalOptions
  ) => WithdrawalResource | Promise<WithdrawalResource>;
};

export type MockDepositsOverrides = {
  readonly list?: (params?: ListDepositsParams) => MockListResult<DepositResource>;
  readonly get?: (depositId: string) => DepositResource | Promise<DepositResource>;
  readonly waitFor?: (
    opts: WaitForDepositOptions
  ) => DepositWaitResult | Promise<DepositWaitResult>;
};

/** The mock's `withdrawals`: the real methods, picked by name. */
export type MockWithdrawals = Pick<
  WithdrawalsClient,
  'quote' | 'create' | 'list' | 'get' | 'waitFor'
>;

/** The mock's `deposits`: the real methods, picked by name. */
export type MockDeposits = Pick<DepositsClient, 'list' | 'get' | 'waitFor'>;

/** Build the mock's `withdrawals`. */
export function createMockWithdrawals(w: MockWithdrawalsOverrides): MockWithdrawals {
  return {
    quote: async (params: WithdrawalQuoteParams, _opts?: RequestOverrides) => {
      const parsed = parseRequestBody(WithdrawalQuoteParamsSchema, params, 'withdrawals.quote');
      if (w.quote) return w.quote(parsed);
      return {
        route: parsed.network === 'solana' ? 'solana_transfer' : 'relay_bridge',
        amountAtomic: parsed.amountAtomic,
        maxNetworkFeeAtomic: '10000',
        maxBridgeCostAtomic: '0',
        minimumDeliveredAtomic: (BigInt(parsed.amountAtomic) - 10000n).toString(),
        availableAtomic: '22500000',
        dailyRemainingAtomic: '2500000000',
        networks: ['solana'],
        refusal: null,
      };
    },
    create: async (body: CreateWithdrawalBody, opts: CreateWithdrawalOptions = {}) => {
      const label = 'withdrawals.create';
      const parsed = parseRequestBody(CreateWithdrawalBodySchema, body, label);
      checkOptions(opts);
      const idempotencyKey = chooseIdempotencyKey(label, opts.idempotencyKey);
      if (w.create) return w.create(parsed, { ...opts, idempotencyKey });
      return {
        withdrawal: {
          ...DEFAULT_WITHDRAWAL,
          amountAtomic: parsed.amountAtomic,
          destination: parsed.destination,
          route: parsed.destination.network === 'solana' ? 'solana_transfer' : 'relay_bridge',
        },
        outcome: 'created',
        idempotentReplay: false,
        idempotencyKey,
      } satisfies WithdrawalCreateResult;
    },
    list: async (params?: ListWithdrawalsParams, _opts?: RequestOverrides) => {
      const limit = pageLimit(params?.limit, 'withdrawals.list');
      const result = w.list ? await w.list(params) : [DEFAULT_WITHDRAWAL];
      return toMockPage(result, limit);
    },
    get: async (withdrawalId: string, _opts?: RequestOverrides) => {
      validateUuid(withdrawalId, 'withdrawalId');
      return w.get ? w.get(withdrawalId) : { ...DEFAULT_WITHDRAWAL, withdrawalId };
    },
    waitFor: async (withdrawalId: string, opts?: WaitForUserWithdrawalOptions) => {
      validateUuid(withdrawalId, 'withdrawalId');
      pollTiming('withdrawals.waitFor', {
        timeoutMs: opts?.timeoutMs ?? 600_000,
        pollIntervalMs: opts?.pollIntervalMs ?? 2_000,
      });
      const result = w.waitFor
        ? await w.waitFor(withdrawalId, opts)
        : {
            ...DEFAULT_WITHDRAWAL,
            withdrawalId,
            status: 'completed',
            deliveredAmountAtomic: DEFAULT_WITHDRAWAL.amountAtomic,
            completedAt: ISO_FIXED,
          };
      opts?.onStatus?.(result);
      return result;
    },
  };
}

/** Build the mock's `deposits`. */
export function createMockDeposits(d: MockDepositsOverrides): MockDeposits {
  return {
    list: async (params?: ListDepositsParams, _opts?: RequestOverrides) => {
      const { limit } = depositsListQuery(params ?? {});
      const result = d.list ? await d.list(params) : [DEFAULT_DEPOSIT];
      return toMockPage(result, limit);
    },
    get: async (depositId: string, _opts?: RequestOverrides) => {
      validateUuid(depositId, 'depositId');
      return d.get ? d.get(depositId) : { ...DEFAULT_DEPOSIT, depositId };
    },
    waitFor: async (opts: WaitForDepositOptions) => {
      depositWaitPlan(opts);
      if (d.waitFor) return d.waitFor(opts);
      return { deposits: [DEFAULT_DEPOSIT], totalAtomic: DEFAULT_DEPOSIT.amountAtomic };
    },
  };
}
