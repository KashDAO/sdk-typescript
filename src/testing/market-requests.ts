/**
 * The mock client's `marketRequests`: its override handlers and their
 * defaults. Re-exported by name from `./index.ts`, which is the
 * `@kashdao/sdk/testing` surface; `createMockKashClient` builds it with
 * {@link createMockMarketRequests}.
 */

import { canonicalMarketRequestId } from '../internal/market-request-ids.js';
import { parseRequestBody } from '../internal/request-body.js';
import { canonicalUuid, pageLimit } from '../internal/request-options.js';
import {
  SubmitMarketRequestBodySchema,
  type MarketRequestQuote,
  type MarketRequestResource,
  type MarketRequestSummary,
  type SubmitMarketRequestBody,
} from '../schemas/market-request.js';

import {
  DEFAULT_MARKET_REQUEST,
  DEFAULT_MARKET_REQUEST_QUOTE,
  DEFAULT_MARKET_REQUEST_SUBMISSION,
  DEFAULT_MARKET_REQUEST_SUMMARY,
} from './fixtures.js';
import { checkOptions, toMockPage, type MockListResult } from './mock-support.js';

import type {
  ListMarketRequestsParams,
  MarketRequestsClient,
  MarketRequestSubmitResult,
  MarketRequestWithdrawResult,
  MarketRequestWriteOptions,
  WaitForMarketRequestStatusOptions,
} from '../clients/market-requests.js';
import type { AccountRequestOverrides } from '../internal/request-options.js';

/** The market request handlers. Each receives the request id lower-cased, as the real client sends it. */
export type MockMarketRequestsOverrides = {
  readonly list?: (
    params?: ListMarketRequestsParams,
    opts?: AccountRequestOverrides
  ) => MockListResult<MarketRequestSummary>;
  readonly get?: (
    requestId: string,
    opts?: AccountRequestOverrides
  ) => MarketRequestResource | Promise<MarketRequestResource>;
  readonly quote?: (
    requestId: string,
    opts?: AccountRequestOverrides
  ) => MarketRequestQuote | Promise<MarketRequestQuote>;
  readonly submit?: (
    requestId: string,
    body: SubmitMarketRequestBody,
    opts?: MarketRequestWriteOptions
  ) => MarketRequestSubmitResult | Promise<MarketRequestSubmitResult>;
  readonly withdraw?: (
    requestId: string,
    opts?: MarketRequestWriteOptions
  ) => MarketRequestWithdrawResult | Promise<MarketRequestWithdrawResult>;
  /** Default: the request `live`, with a market. */
  readonly waitForStatus?: (
    requestId: string,
    opts?: WaitForMarketRequestStatusOptions
  ) => MarketRequestResource | Promise<MarketRequestResource>;
};

/** The mock's `marketRequests`: the real methods, picked by name. */
export type MockMarketRequests = Pick<
  MarketRequestsClient,
  'list' | 'get' | 'quote' | 'submit' | 'withdraw' | 'waitForStatus'
>;

/**
 * Build the mock's `marketRequests`. The methods mirror the real client's
 * client-side checks (UUID ids sent lower-case, the submit body schema, the
 * page limit, the options).
 */
export function createMockMarketRequests(mr: MockMarketRequestsOverrides): MockMarketRequests {
  return {
    list: async (params?: ListMarketRequestsParams, opts?: AccountRequestOverrides) => {
      const limit = pageLimit(params?.limit, 'marketRequests.list');
      if (params?.conversationId !== undefined) {
        canonicalUuid(params.conversationId, 'conversationId');
      }
      checkOptions(opts);
      return toMockPage(
        mr.list ? await mr.list(params, opts) : [DEFAULT_MARKET_REQUEST_SUMMARY],
        limit
      );
    },
    get: async (requestId: string, opts?: AccountRequestOverrides) => {
      const id = canonicalMarketRequestId(requestId);
      checkOptions(opts);
      return mr.get ? mr.get(id, opts) : { ...DEFAULT_MARKET_REQUEST, id };
    },
    quote: async (requestId: string, opts?: AccountRequestOverrides) => {
      const id = canonicalMarketRequestId(requestId);
      checkOptions(opts);
      return mr.quote ? mr.quote(id, opts) : { ...DEFAULT_MARKET_REQUEST_QUOTE, requestId: id };
    },
    submit: async (
      requestId: string,
      body: SubmitMarketRequestBody = {},
      opts?: MarketRequestWriteOptions
    ) => {
      const id = canonicalMarketRequestId(requestId);
      parseRequestBody(SubmitMarketRequestBodySchema, body, 'marketRequests.submit');
      checkOptions(opts);
      if (mr.submit) return mr.submit(id, body, opts);
      return {
        submission: { ...DEFAULT_MARKET_REQUEST_SUBMISSION, requestId: id },
        idempotentReplay: false,
      };
    },
    withdraw: async (requestId: string, opts?: MarketRequestWriteOptions) => {
      const id = canonicalMarketRequestId(requestId);
      checkOptions(opts);
      if (mr.withdraw) return mr.withdraw(id, opts);
      return { marketRequest: { id, status: 'withdrawn' }, idempotentReplay: false };
    },
    waitForStatus: async (requestId: string, opts?: WaitForMarketRequestStatusOptions) => {
      const id = canonicalMarketRequestId(requestId);
      checkOptions(opts);
      const result = mr.waitForStatus
        ? await mr.waitForStatus(id, opts)
        : {
            ...DEFAULT_MARKET_REQUEST,
            id,
            status: 'live',
            generation: 1,
            fee: {
              payer: 'user',
              sponsoredAtomic: '0',
              youPayAtomic: DEFAULT_MARKET_REQUEST.seedAtomic,
              sponsorshipStatus: null,
            },
            market: { id: '00000000-0000-4000-8000-0000000000f1', verified: false },
          };
      opts?.onStatus?.(result);
      return result;
    },
  };
}
