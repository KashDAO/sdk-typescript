/**
 * `@kashdao/sdk/market-requests` (preview): the types, schemas and guard of
 * the market creation API's market requests. The methods are on the client
 * as always, as `kash.marketRequests`.
 *
 * Import from here to name a method's argument or result, to validate a
 * request resource yourself, or to recognise a refused submit with
 * {@link isMarketRequestSubmitBlocked}. The client already validates every
 * response. Served from its own entry so the root, `@kashdao/sdk/schemas` and
 * `@kashdao/sdk/market-conversations` entries do not grow.
 *
 * `MarketRequestsClient` is exported as a type only: the client constructs
 * it, and a class copied into this entry's bundle would never match an
 * instance from the root's under `instanceof`. The guard recognises an error
 * by the SDK's cross-realm brand for the same reason.
 *
 * @module @kashdao/sdk/market-requests
 */

export type { IdempotentReplayFact } from './clients/partner-create-result.js';
export type {
  ListMarketRequestsParams,
  MarketRequestsClient,
  MarketRequestSubmitResult,
  MarketRequestWithdrawResult,
  MarketRequestWriteOptions,
  WaitForMarketRequestStatusOptions,
} from './clients/market-requests.js';
export {
  isMarketRequestSubmitBlocked,
  type MarketRequestSubmitBlockedError,
} from './market-request-guards.js';
export {
  GetMarketRequestQuoteResponseSchema,
  GetMarketRequestResponseSchema,
  ListMarketRequestsResponseSchema,
  MarketRequestAffordabilitySchema,
  MarketRequestBlockerSchema,
  MarketRequestFeePayerSchema,
  MarketRequestFeeSchema,
  MarketRequestLaunchChoiceSchema,
  MarketRequestLaunchModeSchema,
  MarketRequestLaunchPosterSchema,
  MarketRequestLaunchSchema,
  MarketRequestParkReasonSchema,
  MarketRequestQuoteSchema,
  MarketRequestResourceSchema,
  MarketRequestReviewSchema,
  MarketRequestSponsorshipSchema,
  MarketRequestSponsorshipStatusSchema,
  MarketRequestStatusSchema,
  MarketRequestSubmissionSchema,
  MarketRequestSummarySchema,
  MarketRequestWithdrawalSchema,
  SubmitMarketRequestBodySchema,
  SubmitMarketRequestResponseSchema,
  WithdrawMarketRequestResponseSchema,
  type GetMarketRequestQuoteResponse,
  type GetMarketRequestResponse,
  type ListMarketRequestsResponse,
  type MarketRequestAffordability,
  type MarketRequestBlocker,
  type MarketRequestFee,
  type MarketRequestFeePayer,
  type MarketRequestLaunch,
  type MarketRequestLaunchChoice,
  type MarketRequestLaunchMode,
  type MarketRequestLaunchPoster,
  type MarketRequestParkReason,
  type MarketRequestQuote,
  type MarketRequestResource,
  type MarketRequestReview,
  type MarketRequestSponsorship,
  type MarketRequestSponsorshipStatus,
  type MarketRequestStatus,
  type MarketRequestSubmission,
  type MarketRequestSummary,
  type MarketRequestWithdrawal,
  type SubmitMarketRequestBody,
  type SubmitMarketRequestResponse,
  type WithdrawMarketRequestResponse,
} from './schemas/market-request.js';
