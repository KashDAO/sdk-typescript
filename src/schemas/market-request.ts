/**
 * Market request schemas: the wire shapes for `/v1/market-requests*`, the
 * market creation API's submit and status routes.
 *
 * A market request is the draft a market conversation produced. The caller
 * reads its price (`quote`), submits it (the user pays the seed, or Kash
 * covers part of it), and follows it through review until it is `live`, sent
 * back for changes, or ends. Every route needs the `markets:write` scope,
 * reads included. Amounts are atomic USDC (6 decimals) as digit strings.
 *
 * Preview: the routes answer `503 ROUTE_DISABLED` until the market creation
 * API launches.
 */

import { z } from 'zod';

import { openEnum } from './_open-enum.js';
import { UsdcAtomicSchema } from './balance.js';
import { MetaSchema, PaginationSchema } from './envelope.js';

/**
 * A request's status. Open: Kash may add a status, and an unknown one parses
 * as its string; treat it as in progress. `draft` and `changes_requested` can
 * be submitted; `submitted` is in review; `approved` and `dispatching` are
 * being published; `live` has a market; `failed`, `rejected` and `withdrawn`
 * are final.
 */
export const MarketRequestStatusSchema = openEnum([
  'draft',
  'submitted',
  'changes_requested',
  'approved',
  'dispatching',
  'live',
  'failed',
  'rejected',
  'withdrawn',
]);

export type MarketRequestStatus = z.infer<typeof MarketRequestStatusSchema>;

/**
 * Why publishing is parked: the user's balance does not cover the seed
 * (`insufficient_funds`), or Kash has paused funding (`funding_halted`).
 */
export const MarketRequestParkReasonSchema = openEnum(['insufficient_funds', 'funding_halted']);

export type MarketRequestParkReason = z.infer<typeof MarketRequestParkReasonSchema>;

/** Who pays the seed: the user, or a sponsor covering it (a free launch). */
export const MarketRequestFeePayerSchema = openEnum(['user', 'sponsor']);

export type MarketRequestFeePayer = z.infer<typeof MarketRequestFeePayerSchema>;

/** Where a sponsor's cover stands: held for the request, spent on it, or given back. */
export const MarketRequestSponsorshipStatusSchema = openEnum(['promised', 'consumed', 'released']);

export type MarketRequestSponsorshipStatus = z.infer<typeof MarketRequestSponsorshipStatusSchema>;

/**
 * How the market is launched. `kash_and_x`: announced from the user's own X
 * account; `kash_only`: nothing is posted from the user's account; `fixed`:
 * the request already has its announcement, so the launch cannot change.
 */
export const MarketRequestLaunchModeSchema = openEnum(['kash_and_x', 'kash_only', 'fixed']);

export type MarketRequestLaunchMode = z.infer<typeof MarketRequestLaunchModeSchema>;

/**
 * Who posts the announcement. `account`: Kash posts from the user's X
 * account; `creator`: the account is read-only, so the market goes live and
 * the user is asked to post it; `none`: nothing is posted from the user's
 * account (Kash only, a muted account, or a fixed launch).
 */
export const MarketRequestLaunchPosterSchema = openEnum(['account', 'creator', 'none']);

export type MarketRequestLaunchPoster = z.infer<typeof MarketRequestLaunchPosterSchema>;

/** The launch a quote says an `auto` submit would take now, or a submit took. */
export const MarketRequestLaunchSchema = z.object({
  mode: MarketRequestLaunchModeSchema,
  poster: MarketRequestLaunchPosterSchema,
});

export type MarketRequestLaunch = z.infer<typeof MarketRequestLaunchSchema>;

/**
 * One thing that stops a submit. The same shape in a quote's `blockers` and
 * in the `blockers` of a `422 MARKET_REQUEST_SUBMIT_BLOCKED` (read it with
 * `isMarketRequestSubmitBlocked`).
 */
export const MarketRequestBlockerSchema = z.object({
  /**
   * What blocks: `content`, `cover`, `seed`, `fee`, `sponsorship`, `price`,
   * `template`, `readiness`, `wallet` or `launch`. `content` is the draft
   * itself, and `code` names the part. A string: Kash may add a kind.
   */
  field: z.string(),
  /** A stable reason code within the field. */
  code: z.string(),
  /** What blocks, in words you can show the user. */
  message: z.string(),
  /** What to do about it, when Kash can say. */
  suggestion: z.string().nullable(),
  /** Waiting alone can clear it (a cover still being made, for example): quote again later. */
  retryable: z.boolean(),
  /** For a `seed` blocker: the smallest seed accepted, in atomic USDC. */
  minimumAtomic: UsdcAtomicSchema.nullable(),
});

export type MarketRequestBlocker = z.infer<typeof MarketRequestBlockerSchema>;

/** The seed split between Kash's cover and what the user pays. */
export const MarketRequestSponsorshipSchema = z.object({
  sponsored: z.boolean(),
  /** Kash's cover of the seed. Echo it as `expectedSponsoredAtomic` when submitting. */
  sponsoredAtomic: UsdcAtomicSchema,
  /** What the user pays. Echo it as `expectedYouPayAtomic` when submitting. */
  youPayAtomic: UsdcAtomicSchema,
  /** Why the launch is or is not covered. */
  reason: z.string(),
});

export type MarketRequestSponsorship = z.infer<typeof MarketRequestSponsorshipSchema>;

/** Whether the user's balance covers what they pay, beside fees already owed. */
export const MarketRequestAffordabilitySchema = z.object({
  /** Null when the balance could not be read just now: quote again shortly. */
  affordable: z.boolean().nullable(),
  balanceAtomic: UsdcAtomicSchema.nullable(),
  /** Fees of the user's requests already approved or being published. */
  outstandingAtomic: UsdcAtomicSchema.nullable(),
  shortfallAtomic: UsdcAtomicSchema.nullable(),
});

export type MarketRequestAffordability = z.infer<typeof MarketRequestAffordabilitySchema>;

/** The fields every quote carries, submittable or not. */
const marketRequestQuoteBaseShape = {
  requestId: z.guid(),
  status: MarketRequestStatusSchema,
  version: z.number().int().nonnegative(),
  seedAtomic: UsdcAtomicSchema,
  minimumSeedAtomic: UsdcAtomicSchema,
  /** The launch an `auto` submit would take now. Null when the X account could not be read just now. */
  launch: MarketRequestLaunchSchema.nullable(),
  blockers: z.array(MarketRequestBlockerSchema),
  quotedAt: z.iso.datetime({ offset: true }),
};

/**
 * The price of submitting a request now, and everything that stops it,
 * discriminated by `submittable`. A submittable quote (`true`: nothing
 * blocks, so a submit now is expected to be accepted) always carries its
 * `sponsorship`, the price to echo on submit, and its `affordability`; the
 * type has no submittable quote without them, and parsing refuses one
 * rather than reading it as blocked. A quote that is not submittable
 * (`false`) carries them when they were judged, and null when the request
 * cannot be submitted at all (the `status` blocker).
 */
export const MarketRequestQuoteSchema = z.discriminatedUnion('submittable', [
  z.object({
    ...marketRequestQuoteBaseShape,
    sponsorship: MarketRequestSponsorshipSchema,
    affordability: MarketRequestAffordabilitySchema,
    submittable: z.literal(true),
  }),
  z.object({
    ...marketRequestQuoteBaseShape,
    /** Null when the request cannot be submitted (the `status` blocker): no cover was judged. */
    sponsorship: MarketRequestSponsorshipSchema.nullable(),
    /** Null when the request cannot be submitted (the `status` blocker): no balance was judged. */
    affordability: MarketRequestAffordabilitySchema.nullable(),
    submittable: z.literal(false),
  }),
]);

export type MarketRequestQuote = z.infer<typeof MarketRequestQuoteSchema>;

/** The fee a submitted request carries. Null on the request until it is submitted. */
export const MarketRequestFeeSchema = z.object({
  payer: MarketRequestFeePayerSchema,
  sponsoredAtomic: UsdcAtomicSchema,
  youPayAtomic: UsdcAtomicSchema,
  /** Null when no sponsor covers the seed. */
  sponsorshipStatus: MarketRequestSponsorshipStatusSchema.nullable(),
});

export type MarketRequestFee = z.infer<typeof MarketRequestFeeSchema>;

/** The latest decided review of the current generation, in Kash's own words. */
export const MarketRequestReviewSchema = z.object({
  generation: z.number().int().positive(),
  outcome: z.string(),
  reasons: z.array(z.string()),
  /** What to change before submitting again, after `changes_requested`. */
  amendments: z.array(z.string()),
});

export type MarketRequestReview = z.infer<typeof MarketRequestReviewSchema>;

const marketRequestSummaryShape = {
  id: z.guid(),
  status: MarketRequestStatusSchema,
  /** Rises by one with each submit. */
  generation: z.number().int().nonnegative(),
  /** Rises with each change to the draft. */
  version: z.number().int().nonnegative(),
  /** The conversation that drafted the request. */
  conversationId: z.guid(),
  title: z.string(),
  seedAtomic: UsdcAtomicSchema,
  fee: MarketRequestFeeSchema.nullable(),
  /** Set while publishing is parked on funds. */
  parkReason: MarketRequestParkReasonSchema.nullable(),
  /** The market, once `live`. */
  market: z.object({ id: z.guid(), verified: z.boolean() }).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
};

/** A request as `list()` reports it. */
export const MarketRequestSummarySchema = z.object(marketRequestSummaryShape);

export type MarketRequestSummary = z.infer<typeof MarketRequestSummarySchema>;

/** A request as `get()` reports it: the summary, the drafted market and its review. */
export const MarketRequestResourceSchema = z.object({
  ...marketRequestSummaryShape,
  description: z.string().nullable(),
  resolutionCriteria: z.string().nullable(),
  endDate: z.iso.datetime({ offset: true }).nullable(),
  category: z.string().nullable(),
  outcomes: z.array(z.object({ label: z.string(), description: z.string().nullable() })),
  sources: z.array(z.object({ name: z.string().nullable(), url: z.string() })),
  /** Why publishing failed, once `failed`. */
  failure: z.object({ code: z.string(), reason: z.string() }).nullable(),
  review: MarketRequestReviewSchema.nullable(),
  cover: z.object({ ready: z.boolean(), url: z.string().nullable() }),
});

export type MarketRequestResource = z.infer<typeof MarketRequestResourceSchema>;

/** How to launch the market (request side, closed). */
export const MarketRequestLaunchChoiceSchema = z.enum(['auto', 'kash_and_x', 'kash_only']);

export type MarketRequestLaunchChoice = z.infer<typeof MarketRequestLaunchChoiceSchema>;

/**
 * Body for `marketRequests.submit()`. Every field is optional. Mirrors the
 * server's strict schema, so a misspelt or unsupported field fails at the
 * call site.
 */
export const SubmitMarketRequestBodySchema = z
  .object({
    /**
     * The cover the quote showed (`quote.sponsorship.sponsoredAtomic`). If
     * Kash's cover is now smaller, the submit is refused rather than charging
     * more. Omit when no price was shown.
     */
    expectedSponsoredAtomic: UsdcAtomicSchema.optional(),
    /**
     * What the quote said the user pays (`quote.sponsorship.youPayAtomic`).
     * If the price is now higher, the submit is refused. Omit when no price
     * was shown.
     */
    expectedYouPayAtomic: UsdcAtomicSchema.optional(),
    /**
     * `auto` (the API's default): keeps a launch already chosen for this
     * request; otherwise announces from the user's own X account when one is
     * connected, and launches Kash only when none is. `kash_and_x`: announce
     * from the user's X account, refused `409 CREATOR_X_ACCOUNT_REQUIRED`
     * when none is connected. `kash_only`: nothing is posted from the user's
     * account.
     */
    launch: MarketRequestLaunchChoiceSchema.optional(),
  })
  .strict();

export type SubmitMarketRequestBody = z.infer<typeof SubmitMarketRequestBodySchema>;

/** What a submit recorded. */
export const MarketRequestSubmissionSchema = z.object({
  requestId: z.guid(),
  /** The generation this submit started. */
  generation: z.number().int().positive(),
  /** `submitted`: the request is in review. */
  status: MarketRequestStatusSchema,
  feePayer: MarketRequestFeePayerSchema,
  sponsored: z.boolean(),
  sponsoredAmountAtomic: UsdcAtomicSchema,
  /** What the user pays, debited after review approves the request. */
  contributionAmountAtomic: UsdcAtomicSchema,
  sponsorshipReason: z.string(),
  /** The launch this submit took. */
  launch: MarketRequestLaunchSchema,
});

export type MarketRequestSubmission = z.infer<typeof MarketRequestSubmissionSchema>;

/** What a withdraw left: the request, `withdrawn`. */
export const MarketRequestWithdrawalSchema = z.object({
  id: z.guid(),
  status: MarketRequestStatusSchema,
});

export type MarketRequestWithdrawal = z.infer<typeof MarketRequestWithdrawalSchema>;

/**
 * `_meta` of the two write routes. The `Idempotent-Replay` response header
 * is what says a response is a replay, and the SDK reports it as
 * `idempotentReplay`.
 */
const WriteMetaSchema = MetaSchema.extend({ idempotent: z.boolean() });

/** Wire envelope for `GET /v1/market-requests/{requestId}`. */
export const GetMarketRequestResponseSchema = z.object({
  marketRequest: MarketRequestResourceSchema,
  /** Cross-endpoint dual-key alias: identical to `marketRequest` when present. */
  data: MarketRequestResourceSchema.optional(),
  _meta: MetaSchema,
});

export type GetMarketRequestResponse = z.infer<typeof GetMarketRequestResponseSchema>;

/** Wire envelope for `GET /v1/market-requests/{requestId}/quote`. */
export const GetMarketRequestQuoteResponseSchema = z.object({
  quote: MarketRequestQuoteSchema,
  /** Cross-endpoint dual-key alias: identical to `quote` when present. */
  data: MarketRequestQuoteSchema.optional(),
  _meta: MetaSchema,
});

export type GetMarketRequestQuoteResponse = z.infer<typeof GetMarketRequestQuoteResponseSchema>;

/** Wire envelope for `POST /v1/market-requests/{requestId}/submit`. */
export const SubmitMarketRequestResponseSchema = z.object({
  submission: MarketRequestSubmissionSchema,
  /** Cross-endpoint dual-key alias: identical to `submission` when present. */
  data: MarketRequestSubmissionSchema.optional(),
  _meta: WriteMetaSchema,
});

export type SubmitMarketRequestResponse = z.infer<typeof SubmitMarketRequestResponseSchema>;

/** Wire envelope for `POST /v1/market-requests/{requestId}/withdraw`. */
export const WithdrawMarketRequestResponseSchema = z.object({
  marketRequest: MarketRequestWithdrawalSchema,
  /** Cross-endpoint dual-key alias: identical to `marketRequest` when present. */
  data: MarketRequestWithdrawalSchema.optional(),
  _meta: WriteMetaSchema,
});

export type WithdrawMarketRequestResponse = z.infer<typeof WithdrawMarketRequestResponseSchema>;

/** Wire envelope for `GET /v1/market-requests`: the caller's requests, newest first. */
export const ListMarketRequestsResponseSchema = z.object({
  data: z.array(MarketRequestSummarySchema),
  pagination: PaginationSchema,
  _meta: MetaSchema,
});

export type ListMarketRequestsResponse = z.infer<typeof ListMarketRequestsResponseSchema>;
