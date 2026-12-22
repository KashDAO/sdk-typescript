/**
 * Wire-shape contract test — runs in both the monorepo AND the public
 * mirror repo's CI.
 *
 * Asserts that the SDK's local schemas parse the canonical wire shapes
 * the public API emits. The fixtures below are hand-written and
 * cross-checked against the API's Zod source by the **separate**
 * `api-drift.private.test.ts` file (monorepo-only — excluded from the
 * public mirror so it can run without monorepo access).
 *
 * If the API ever changes a response shape:
 *   1. The drift test fails first inside the monorepo CI (the API
 *      Zod schema rejects the SDK fixture, OR a structural diff).
 *   2. The fix is to update both the SDK schema AND the fixture in
 *      this file.
 *   3. The public mirror sync picks up the new fixture + schema and
 *      its CI re-validates the parity.
 *
 * This split is the standard "public client, private server" pattern
 * — the SDK can be open-sourced without exposing the server-side
 * Zod definitions.
 */

import { describe, expect, it } from 'vitest';

// SDK schemas — the consumer-facing copy.
import {
  AccountKeySchema,
  AccountResourceSchema,
  AccountSecurityEventSchema,
  AccountUsageResponseSchema,
  AccountUsageSchema,
  GetAccountResponseSchema,
  ListAccountKeysResponseSchema,
  ListAccountSecurityEventsResponseSchema,
} from '../../src/schemas/account.js';
import {
  CreateAccountResponseSchema,
  IssueAccountKeyResponseSchema,
  IssuedAccountKeySchema,
  RecoverAccountKeyResponseSchema,
  RecoveredAccountKeySchema,
  ReplayedAccountKeyResponseSchema,
  ReplayedAccountKeySchema,
  RotateAccountSecretResponseSchema,
} from '../../src/schemas/accounts.js';
import { BalanceResourceSchema, GetBalanceResponseSchema } from '../../src/schemas/balance.js';
import { GetDepositResponseSchema, ListDepositsResponseSchema } from '../../src/schemas/deposit.js';
import {
  GetMarketResponseSchema,
  ListMarketsResponseSchema,
  ListPredictionsResponseSchema,
  MarketResourceSchema,
  PredictionResourceSchema,
} from '../../src/schemas/market.js';
import {
  GetMarketConversationResponseSchema,
  ListMarketConversationMessagesResponseSchema,
  ListMarketConversationsResponseSchema,
  MarketConversationStateSchema,
  MarketConversationTurnSchema,
  SendMarketConversationMessageBodySchema,
  SendMarketConversationMessageResponseSchema,
  StartMarketConversationResponseSchema,
} from '../../src/schemas/market-conversation.js';
import {
  GetMarketRequestQuoteResponseSchema,
  GetMarketRequestResponseSchema,
  ListMarketRequestsResponseSchema,
  MarketRequestQuoteSchema,
  MarketRequestResourceSchema,
  SubmitMarketRequestBodySchema,
  SubmitMarketRequestResponseSchema,
  WithdrawMarketRequestResponseSchema,
} from '../../src/schemas/market-request.js';
import {
  PortfolioSummaryResponseSchema,
  PositionResourceSchema,
  PositionsResponseSchema,
} from '../../src/schemas/portfolio.js';
import {
  CreatePartnerAccountBodySchema,
  GetPartnerAccountResponseSchema,
  ListPartnerAccountsResponseSchema,
  PartnerAccountResourceSchema,
  UpdatePartnerAccountBodySchema,
  WritePartnerAccountResponseSchema,
} from '../../src/schemas/partner-account.js';
import {
  CreatePartnerWithdrawalBodySchema,
  CreatePartnerWithdrawalResponseSchema,
  GetPartnerWithdrawalResponseSchema,
  ListPartnerWithdrawalsResponseSchema,
  PartnerWithdrawalQuoteResponseSchema,
  PartnerWithdrawalQuoteSchema,
  PartnerWithdrawalResourceSchema,
} from '../../src/schemas/partner-withdrawal.js';
import { QuoteResponseSchema } from '../../src/schemas/quote.js';
import {
  GetTraceResponseSchema,
  TraceEventSchema,
  TraceResourceSchema,
} from '../../src/schemas/trace.js';
import {
  ConfirmTradeBodySchema,
  ConfirmTradeResponseSchema,
  CreateTradeAcceptedResponseSchema,
  CreateTradeBodySchema,
  CreateTradeCreatedResponseSchema,
  GetTradeResponseSchema,
  ListTradesResponseSchema,
  TradeResourceSchema,
} from '../../src/schemas/trade.js';
import {
  ListWebhookEventsResponseSchema,
  RedeliverWebhookResponseSchema,
  RotateWebhookSecretResponseSchema,
  WebhookEventResourceSchema,
} from '../../src/schemas/webhook.js';
import {
  TradeCompletedPayloadSchema,
  TradeConfirmationRequiredPayloadSchema,
  TradeFailedPayloadSchema,
  WebhookEventSchema,
} from '../../src/schemas/webhook-event.js';

import {
  CreateWithdrawalBodySchema,
  CreateWithdrawalResponseSchema,
  GetWithdrawalResponseSchema,
  ListWithdrawalsResponseSchema,
  WithdrawalQuoteParamsSchema,
  WithdrawalQuoteResponseSchema,
} from '../../src/schemas/withdrawal.js';

import type { z } from 'zod';

// -----------------------------------------------------------------
// Canonical wire-shape fixtures.
//
// These are the SOURCE OF TRUTH for what the public API emits as of
// the SDK version at the top of `package.json`. They MUST match the
// server-side Zod schemas — `api-drift.private.test.ts` (monorepo-
// only) verifies that side.
// -----------------------------------------------------------------

export const FIXTURE_MARKET = {
  id: '00000000-0000-0000-0000-000000000001',
  contractAddress: '0xabc',
  chainId: 8453,
  title: 'Will it rain?',
  description: 'A market about weather.',
  status: 'ACTIVE' as const,
  outcomeCount: 2,
  outcomes: [
    { index: 0, label: 'Yes', probability: 0.6 },
    { index: 1, label: 'No', probability: 0.4 },
  ],
  imageUrl: null,
  createdAt: '2026-04-30T12:00:00.000Z',
  expiresAt: '2026-05-30T12:00:00.000Z',
  freezeAt: '2026-05-30T11:55:00.000Z',
  resolvedAt: null,
  resolution: null,
  resolutionState: null,
  tradeable: true,
  notTradeableReason: null,
};

/**
 * A market cancelled on chain: `status` stays ACTIVE, and only `tradeable` /
 * `notTradeableReason` say it will refuse a trade.
 */
export const FIXTURE_MARKET_CANCELLED = {
  ...FIXTURE_MARKET,
  id: '00000000-0000-0000-0000-000000000002',
  tradeable: false,
  notTradeableReason: 'cancelled' as const,
};

export const FIXTURE_TRADE = {
  id: '00000000-0000-0000-0000-000000000010',
  marketId: '00000000-0000-0000-0000-000000000001',
  outcomeIndex: 0,
  amount: '100.500000',
  side: 'buy' as const,
  status: 'completed' as const,
  correlationId: '00000000-0000-0000-0000-000000000099',
  clientRequestId: null,
  txHash: '0x' + 'a'.repeat(64),
  tokensOut: '1234567890123456789',
  errorCode: null,
  errorMessage: null,
  webhookDelivery: {
    status: 'delivered' as const,
    attempts: 1,
    lastAttemptedAt: '2026-04-30T12:01:00.500Z',
    lastStatusCode: 200,
    lastFailureCode: null,
    terminalFailureAt: null,
  },
  metadata: { strategy: 'momentum-v2' },
  createdAt: '2026-04-30T12:00:00.000Z',
  updatedAt: '2026-04-30T12:01:00.000Z',
};

export const FIXTURE_POSITION = {
  marketId: '00000000-0000-0000-0000-000000000001',
  outcomeIndex: 0,
  shares: '1000000000000000000',
  costBasisAtomic: '50000000',
  tradeCount: 1,
  firstTradeAt: '2026-04-30T12:00:00.000Z',
  lastTradeAt: '2026-04-30T12:00:00.000Z',
};

export const FIXTURE_META = {
  requestId: 'req-1',
  timestamp: '2026-04-30T12:00:00.000Z',
};

export const FIXTURE_QUOTE_MARKET_SUMMARY = {
  id: '00000000-0000-0000-0000-000000000001',
  contractAddress: '0xabc',
  chainId: 8453,
  outcomes: [
    { index: 0, label: 'Yes', probability: 0.62 },
    { index: 1, label: 'No', probability: 0.38 },
  ],
  status: 'ACTIVE' as const,
  tradeable: true,
  notTradeableReason: null,
};

export const FIXTURE_QUOTE_BUY = {
  action: 'buy' as const,
  outcomeIndex: 0,
  amountIn: '100000000', // 100 USDC atomic
  tokensOut: '149231587123456789012',
  reserveAfter: '500000000000000000000',
  c: '987654321987654321',
  pAfter: ['620000000000000000', '380000000000000000'],
  qAfter: ['1500000000000000000000', '1000000000000000000000'],
  effectivePrice: 0.6701234,
  impliedProbability: 0.62,
};

export const FIXTURE_QUOTE_SELL = {
  action: 'sell' as const,
  outcomeIndex: 0,
  tokensIn: '1000000000000000000', // 1 token WAD
  usdcOut: '618000',
  grossRelease: '620000000000000000',
  reserveAfter: '500000000000000000000',
  c: '987654321987654321',
  pAfter: ['620000000000000000', '380000000000000000'],
  qAfter: ['1499000000000000000000', '1000000000000000000000'],
  effectivePrice: 0.000000000000618,
  impliedProbability: 0.62,
};

export const FIXTURE_UNITS = { usdc: 'atomic-6' as const, token: 'wad-18' as const };

export const FIXTURE_TRACE_EVENT_INTENT = {
  type: 'com.kash.intent.parsed.v1',
  occurredAt: '2026-05-02T12:00:00.000Z',
  sequenceNumber: 0,
  data: {
    tradeId: '00000000-0000-0000-0000-000000000010',
    marketId: '00000000-0000-0000-0000-000000000001',
    outcomeIndex: 0,
    side: 'buy' as const,
    amount: '100',
  },
};

export const FIXTURE_TRACE_EVENT_EXECUTED = {
  type: 'com.kash.trade.executed.v1',
  occurredAt: '2026-05-02T12:00:03.000Z',
  sequenceNumber: 3,
  data: {
    tradeId: '00000000-0000-0000-0000-000000000010',
    txHash: '0x' + 'a'.repeat(64),
    tokensOut: '149231587123456789012',
  },
};

export const FIXTURE_TRACE = {
  correlationId: '33333333-3333-3333-3333-333333333333',
  events: [FIXTURE_TRACE_EVENT_INTENT, FIXTURE_TRACE_EVENT_EXECUTED],
  retention: { windowDays: 90, expired: false },
};

export const FIXTURE_PREDICTION = {
  id: 'pred-01',
  marketId: '00000000-0000-0000-0000-000000000001',
  outcomeIndex: 0,
  side: 'buy' as const,
  usdcIn: '100000000',
  usdcOut: null,
  tokensIn: null,
  tokensOut: '149231587123456789012',
  price: '0.6701234',
  probability: '0.62',
  timestamp: '2026-04-30T12:00:00.000Z',
  blockNumber: '12345678',
  transactionHash: '0x' + 'a'.repeat(64),
  logIndex: 0,
};

export const FIXTURE_ACCOUNT_USAGE = {
  apiKeyId: '00000000-0000-0000-0000-000000000099',
  generatedAt: '2026-04-30T12:00:00.000Z',
  trades: {
    '24h': {
      total: 12,
      completed: 11,
      failed: 1,
      successRate: 0.9166666666666667,
      latencyMs: { p50: 850, p99: 4_200 },
    },
    '7d': { total: 87, completed: 84, failed: 3, successRate: 0.9655172413793104 },
    '30d': { total: 350, completed: 335, failed: 15, successRate: 0.9571428571428572 },
  },
  webhooks: {
    '7d': { emitted: 84, delivered: 82, failed: 2, successRate: 0.9761904761904762 },
  },
  auth: {
    '24h': { failures: 0, rateLimitRejections: 0 },
  },
};

/** `GET /v1/account`: an agent account whose wallet is provisioned. */
export const FIXTURE_ACCOUNT_RESOURCE = {
  id: '3f2b8c1e-4a5d-4e6f-9a7b-1c2d3e4f5a6b',
  createdAt: '2026-12-18T09:00:00.000Z',
  operatedBy: 'agent' as const,
  depositAddress: 'KashAgentWa11et111111111111111111111111111',
  usdcTokenAccount: 'KashAgentUsdcAccount1111111111111111111111',
  registrationCountry: 'CA',
};

/** One entry of `GET /v1/account/keys`. */
export const FIXTURE_ACCOUNT_KEY = {
  id: '7e6d5c4b-3a29-4817-a6f5-e4d3c2b1a098',
  name: 'trading agent',
  prefix: 'kash_test_Ab12Cd',
  scopes: ['markets:read', 'trades:write'],
  createdAt: '2026-12-18T09:01:00.000Z',
  lastUsedAt: '2026-12-18T09:02:00.000Z',
  expiresAt: null,
  revokedAt: null,
};

/** One entry of `GET /v1/account/security-events`: a recovery, and one whose key is gone. */
export const FIXTURE_ACCOUNT_SECURITY_EVENT = {
  id: '11111111-2222-4333-8444-555555555555',
  action: 'recovered' as const,
  occurredAt: '2026-12-18T09:05:00.000Z',
  keyId: '7e6d5c4b-3a29-4817-a6f5-e4d3c2b1a098',
  keyPrefix: 'kash_test_Ab12Cd',
  source: 'public_api',
};

export const FIXTURE_ACCOUNT_SECURITY_EVENT_KEY_GONE = {
  ...FIXTURE_ACCOUNT_SECURITY_EVENT,
  id: '11111111-2222-4333-8444-666666666666',
  action: 'revoked' as const,
  keyId: null,
  keyPrefix: null,
  source: null,
};

export const FIXTURE_ACCOUNT_PAGINATION = { cursor: 'c-2', hasMore: true, limit: 50 };

/** `POST /v1/accounts` (202) and the bodies of the account-secret routes. */
export const FIXTURE_ACCOUNT_SIGNUP = {
  signupId: '3f2b8c1e-4a5d-4e6f-9a7b-1c2d3e4f5a6b',
  status: 'provisioning' as const,
};

export const FIXTURE_WRITE_META = { ...FIXTURE_META, idempotent: false };

/** A synthetic secret: 43 base64url characters, the shape the API takes. */
export const FIXTURE_ACCOUNT_SECRET = 'Zq3_vT8-xW2yN5mK9pL4rB7cD1fG6hJ0sA3eU8iO2nQ';

export const FIXTURE_CREATE_ACCOUNT_BODY = {
  termsVersion: '2025-06-01',
  accountSecret: FIXTURE_ACCOUNT_SECRET,
  name: 'my agent',
};

export const FIXTURE_ACCOUNT_KEY_REQUEST_BODY = {
  accountSecret: FIXTURE_ACCOUNT_SECRET,
  name: 'trading agent',
  scopes: ['markets:read', 'trades:write'],
};

/** `201` of `/keys`: the key, returned once. */
export const FIXTURE_ISSUED_ACCOUNT_KEY = {
  id: '7e6d5c4b-3a29-4817-a6f5-e4d3c2b1a098',
  key: 'kash_test_Ab12Cd34Ef56Gh78Ij90Kl12Mn34Op56',
  prefix: 'kash_test_Ab12Cd',
  name: 'trading agent',
  scopes: ['markets:read', 'trades:write'],
  tier: 'free',
  createdAt: '2026-12-18T09:01:00.000Z',
};

/** `201` of `/recover`. */
export const FIXTURE_RECOVERED_ACCOUNT_KEY = { ...FIXTURE_ISSUED_ACCOUNT_KEY, revokedCount: 2 };

/** `200` of a replayed `/keys` or `/recover`: no key. */
export const FIXTURE_REPLAYED_ACCOUNT_KEY = {
  id: '7e6d5c4b-3a29-4817-a6f5-e4d3c2b1a098',
  prefix: 'kash_test_Ab12Cd',
  status: 'revoked' as const,
  createdAt: '2026-12-18T09:01:00.000Z',
};

export const FIXTURE_WEBHOOK_EVENT = {
  id: '00000000-0000-0000-0000-000000000020',
  eventType: 'trade.completed',
  tradeRequestId: '00000000-0000-0000-0000-000000000010',
  emittedAt: '2026-04-30T12:00:00.000Z',
  outboxEmittedAt: '2026-04-30T12:00:00.500Z',
  replayCount: 0,
  status: 'delivered' as const,
  delivery: {
    attempts: 1,
    lastAttemptedAt: '2026-04-30T12:00:01.000Z',
    lastDeliveredAt: '2026-04-30T12:00:01.000Z',
    lastStatusCode: 200,
    lastFailureCode: null,
    lastErrorMessage: null,
    terminalFailureAt: null,
  },
};

// Webhook delivery payloads — the JSON body the customer's endpoint
// receives. `data` shape per `event.type`.

export const FIXTURE_TRADE_COMPLETED_PAYLOAD = {
  status: 'completed' as const,
  tradeId: '00000000-0000-0000-0000-000000000010',
  marketId: '00000000-0000-0000-0000-000000000001',
  outcomeIndex: 0,
  amount: '100',
  side: 'buy' as const,
  metadata: { strategy: 'momentum-v2' },
  txHash: '0x' + 'a'.repeat(64),
  tokensOut: '149231587123456789012',
};

export const FIXTURE_TRADE_FAILED_PAYLOAD = {
  status: 'failed' as const,
  tradeId: '00000000-0000-0000-0000-000000000010',
  marketId: '00000000-0000-0000-0000-000000000001',
  outcomeIndex: 0,
  amount: '100',
  side: 'buy' as const,
  metadata: {},
  errorCode: 'INSUFFICIENT_BALANCE',
  errorMessage: 'Smart account balance is below the trade amount.',
};

export const FIXTURE_TRADE_CONFIRMATION_REQUIRED_PAYLOAD = {
  status: 'pending_confirmation' as const,
  tradeId: '00000000-0000-0000-0000-000000000010',
  marketId: '00000000-0000-0000-0000-000000000001',
  outcomeIndex: 0,
  amount: '5000',
  side: 'buy' as const,
  metadata: {},
  confirmationExpiresAt: '2026-04-30T12:30:00.000Z',
};

export const FIXTURE_WEBHOOK_EVENT_TRADE_COMPLETED = {
  id: '00000000-0000-0000-0000-000000000050',
  type: 'trade.completed' as const,
  apiVersion: '2026-05-02',
  createdAt: '2026-04-30T12:00:00.000Z',
  data: FIXTURE_TRADE_COMPLETED_PAYLOAD,
};

export const FIXTURE_WEBHOOK_EVENT_TRADE_FAILED = {
  id: '00000000-0000-0000-0000-000000000051',
  type: 'trade.failed' as const,
  apiVersion: '2026-05-02',
  createdAt: '2026-04-30T12:00:00.000Z',
  data: FIXTURE_TRADE_FAILED_PAYLOAD,
};

export const FIXTURE_WEBHOOK_EVENT_TRADE_CONFIRMATION_REQUIRED = {
  id: '00000000-0000-0000-0000-000000000052',
  type: 'trade.confirmation-required' as const,
  apiVersion: '2026-05-02',
  createdAt: '2026-04-30T12:00:00.000Z',
  data: FIXTURE_TRADE_CONFIRMATION_REQUIRED_PAYLOAD,
};

// Partner webhooks: one canonical body per type, keyed by `type`. Values
// are shapes production sends: a base58 Solana address and signature, an
// Arc `0x` address, USDC in atomic units.

const PARTNER_ACCOUNT_REF = {
  accountId: '00000000-0000-0000-0000-000000000070',
  externalId: 'user-8841',
};

const SOLANA_SIGNATURE =
  '3C7V6ugFiyv4Kq7VRWQHAA9qHcfGRosKP8WEyM9Lv2Uqa3SJkuT26t9YjhPzTKnvqZguVG3jjuUg2UHfqRKoLP97';

const ARC_TX_HASH = '0x' + 'b'.repeat(64);

const ARC_DESTINATION = {
  network: 'arc' as const,
  address: '0x' + 'c'.repeat(40),
};

const SOLANA_DESTINATION = {
  network: 'solana' as const,
  address: '8yYpcE7Jx9NmXNMGR6NGumBUu4UBpMTVQW44P9hwikyh',
};

const PARTNER_WITHDRAWAL_COMMON = {
  ...PARTNER_ACCOUNT_REF,
  withdrawalId: '00000000-0000-0000-0000-000000000071',
  amountAtomic: '2500000',
  // To Arc nothing is measured as delivered; the quote guarantees a minimum.
  deliveredAmountAtomic: null,
  minimumDeliveredAtomic: '2490000',
  destination: ARC_DESTINATION,
};

export const FIXTURE_PARTNER_WEBHOOK_PAYLOADS = {
  'account.active': {
    ...PARTNER_ACCOUNT_REF,
    status: 'active' as const,
    depositAddress: '8yYpcE7Jx9NmXNMGR6NGumBUu4UBpMTVQW44P9hwikyh',
    activatedAt: '2026-11-07T09:59:00.000Z',
  },
  'account.provisioning_failed': {
    ...PARTNER_ACCOUNT_REF,
    status: 'provisioning_failed' as const,
    reason: 'privy_refused' as const,
    failedAt: '2026-11-07T09:59:00.000Z',
  },
  'account.destination_changed': {
    ...PARTNER_ACCOUNT_REF,
    previousDestination: SOLANA_DESTINATION,
    destination: ARC_DESTINATION,
    changedAt: '2026-11-07T10:05:00.000Z',
  },
  'account.released': {
    ...PARTNER_ACCOUNT_REF,
    status: 'released' as const,
    releasedAt: '2026-11-07T12:00:00.000Z',
  },
  'withdrawal.submitted': {
    ...PARTNER_WITHDRAWAL_COMMON,
    status: 'pending' as const,
    submittedAt: '2026-11-07T10:30:00.000Z',
  },
  'withdrawal.completed': {
    ...PARTNER_WITHDRAWAL_COMMON,
    status: 'completed' as const,
    transactionHash: SOLANA_SIGNATURE,
    destinationTransactionHash: ARC_TX_HASH,
    completedAt: '2026-11-07T10:32:00.000Z',
  },
  'withdrawal.failed': {
    ...PARTNER_WITHDRAWAL_COMMON,
    status: 'cancelled' as const,
    errorCode: 'bridge_refunded' as const,
    errorMessage: "The bridge to Arc failed and the USDC was returned to the account's wallet.",
    failedAt: '2026-11-07T10:40:00.000Z',
  },
  'payout.completed': {
    ...PARTNER_ACCOUNT_REF,
    payoutId: '00000000-0000-0000-0000-000000000072',
    marketId: '00000000-0000-0000-0000-000000000001',
    outcomeIndex: 1,
    amountAtomic: '5000000',
    chainRef: 'solana:mainnet-beta',
    transactionHash: SOLANA_SIGNATURE,
    paidAt: '2026-11-07T11:00:00.000Z',
  },
};

export type PartnerWebhookFixtureType = keyof typeof FIXTURE_PARTNER_WEBHOOK_PAYLOADS;

/** The full delivery body for a partner webhook fixture. */
export function partnerWebhookEnvelope(type: PartnerWebhookFixtureType): {
  id: string;
  type: PartnerWebhookFixtureType;
  apiVersion: string;
  createdAt: string;
  data: (typeof FIXTURE_PARTNER_WEBHOOK_PAYLOADS)[PartnerWebhookFixtureType];
} {
  return {
    id: '00000000-0000-0000-0000-000000000053',
    type,
    apiVersion: '2026-08-19',
    createdAt: '2026-11-07T12:00:00.000Z',
    data: FIXTURE_PARTNER_WEBHOOK_PAYLOADS[type],
  };
}

export const PARTNER_WEBHOOK_FIXTURE_TYPES = Object.keys(
  FIXTURE_PARTNER_WEBHOOK_PAYLOADS
) as PartnerWebhookFixtureType[];

// Partner REST resources: accounts, withdrawals, the withdrawal quote and
// the balance a partner reads for an account. Same production shapes as the
// webhook fixtures above.

export const FIXTURE_PARTNER_ACCOUNT = {
  accountId: PARTNER_ACCOUNT_REF.accountId,
  externalId: PARTNER_ACCOUNT_REF.externalId,
  status: 'active' as const,
  depositAddress: SOLANA_DESTINATION.address,
  destination: ARC_DESTINATION,
  country: 'GB',
  createdAt: '2026-11-07T09:58:00.000Z',
};

/** The account as `create` first answers it: no wallet yet. */
export const FIXTURE_PARTNER_ACCOUNT_PROVISIONING = {
  ...FIXTURE_PARTNER_ACCOUNT,
  status: 'provisioning' as const,
  depositAddress: null,
};

export const FIXTURE_CREATE_PARTNER_ACCOUNT_BODY = {
  externalId: PARTNER_ACCOUNT_REF.externalId,
  destination: ARC_DESTINATION,
  country: 'GB',
  consent: { acceptedAt: '2026-11-07T09:57:00Z', termsVersion: 'kash-partner-2026-11' },
  email: 'user-8841@example.com',
};

export const FIXTURE_PARTNER_WITHDRAWAL = {
  withdrawalId: PARTNER_WITHDRAWAL_COMMON.withdrawalId,
  accountId: PARTNER_ACCOUNT_REF.accountId,
  amountAtomic: '2500000',
  deliveredAmountAtomic: null,
  minimumDeliveredAtomic: null,
  status: 'pending' as const,
  destination: ARC_DESTINATION,
  transactionHash: null,
  destinationTransactionHash: null,
  networkFeeAtomic: null,
  createdAt: '2026-11-07T10:30:00.000Z',
  updatedAt: '2026-11-07T10:30:00.000Z',
};

/** A completed withdrawal to Arc: the bridge's guaranteed minimum, both transactions. */
export const FIXTURE_PARTNER_WITHDRAWAL_COMPLETED = {
  ...FIXTURE_PARTNER_WITHDRAWAL,
  status: 'completed' as const,
  minimumDeliveredAtomic: '2490000',
  transactionHash: SOLANA_SIGNATURE,
  destinationTransactionHash: ARC_TX_HASH,
  networkFeeAtomic: '8000',
  updatedAt: '2026-11-07T10:32:00.000Z',
};

export const FIXTURE_PARTNER_WITHDRAWAL_QUOTE = {
  amountAtomic: '2500000',
  destination: ARC_DESTINATION,
  receiveAtomic: '2490000',
  receiveEstimated: true,
  estimatedSeconds: 45,
  maxAmountAtomic: '24990000',
  networkFeeAtomic: '10000',
  networkFeeEstimated: true,
  totalDebitAtomic: '2510000',
};

export const FIXTURE_BALANCE = {
  usdcAtomic: '25000000',
  pendingWithdrawalsAtomic: '2500000',
  availableAtomic: '22500000',
  observedAt: '2026-11-07T10:31:00.000Z',
};

export const FIXTURE_MARKET_CONVERSATION = {
  id: '5b1d2c3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e',
  createdAt: '2026-11-21T09:00:00.000Z',
};

export const FIXTURE_MARKET_CONVERSATION_MESSAGE = {
  id: '6c2e3d4f-5a6b-4c7d-9e8f-0a1b2c3d4e5f',
  conversationId: FIXTURE_MARKET_CONVERSATION.id,
  createdAt: '2026-11-21T09:00:05.000Z',
};

export const FIXTURE_MARKET_CONVERSATION_STATE = {
  ...FIXTURE_MARKET_CONVERSATION,
  status: 'queued' as const,
  queuePosition: 2,
  estimatedWaitSeconds: 40,
  readyToPublish: false,
  marketRequestId: null,
  latestMessage: {
    id: FIXTURE_MARKET_CONVERSATION_MESSAGE.id,
    status: 'pending' as const,
    createdAt: FIXTURE_MARKET_CONVERSATION_MESSAGE.createdAt,
  },
};

export const FIXTURE_MARKET_CONVERSATION_TURN = {
  turnNumber: 1,
  role: 'assistant' as const,
  content: 'What should the market resolve on, and by when?',
  revision: 1,
  createdAt: '2026-11-21T09:00:20.000Z',
  updatedAt: '2026-11-21T09:00:20.000Z',
};

export const FIXTURE_MARKET_CONVERSATION_MESSAGE_BODY = {
  content: 'Will Calgary get more than 10 cm of snow on 1 December 2026?',
  declaredAction: 'create_market' as const,
  timezone: 'America/Edmonton',
};

/** A request in review: sponsored in part, submitted once. */
export const FIXTURE_MARKET_REQUEST_SUMMARY = {
  id: '7d3f4e5a-6b7c-4d8e-9f0a-1b2c3d4e5f60',
  status: 'submitted' as const,
  generation: 1,
  version: 3,
  conversationId: FIXTURE_MARKET_CONVERSATION.id,
  title: 'Will Calgary get more than 10 cm of snow on 1 December 2026?',
  seedAtomic: '20000000',
  fee: {
    payer: 'sponsor' as const,
    sponsoredAtomic: '15000000',
    youPayAtomic: '5000000',
    sponsorshipStatus: 'promised' as const,
  },
  parkReason: null,
  market: null,
  createdAt: '2026-11-21T09:01:00.000Z',
  updatedAt: '2026-11-21T09:10:00.000Z',
};

/** The request read after review sent it back for changes. */
export const FIXTURE_MARKET_REQUEST = {
  ...FIXTURE_MARKET_REQUEST_SUMMARY,
  status: 'changes_requested' as const,
  description: 'Resolves Yes if Environment Canada records more than 10 cm of snow in Calgary.',
  resolutionCriteria:
    'The daily snowfall Environment Canada reports for Calgary on 1 December 2026.',
  endDate: '2026-12-02T07:00:00.000Z',
  category: 'weather',
  outcomes: [
    { label: 'Yes', description: 'More than 10 cm' },
    { label: 'No', description: null },
  ],
  sources: [
    { name: 'Environment Canada', url: 'https://weather.gc.ca' },
    { name: null, url: 'https://example.org/snow' },
  ],
  failure: null,
  review: {
    generation: 1,
    outcome: 'changes_requested',
    reasons: ['The resolution source must publish a daily figure.'],
    amendments: ['Name the Calgary International Airport station.'],
  },
  cover: { ready: true, url: 'https://cdn.kash.bot/covers/7d3f4e5a.png' },
};

export const FIXTURE_MARKET_REQUEST_BLOCKER = {
  field: 'seed',
  code: 'seed_below_minimum',
  message: 'The seed is below the minimum.',
  suggestion: 'Raise the seed to at least 10 USDC.',
  retryable: false,
  minimumAtomic: '10000000',
};

export const FIXTURE_MARKET_REQUEST_QUOTE = {
  requestId: FIXTURE_MARKET_REQUEST_SUMMARY.id,
  status: 'draft' as const,
  version: 3,
  seedAtomic: '20000000',
  minimumSeedAtomic: '10000000',
  sponsorship: {
    sponsored: true,
    sponsoredAtomic: '15000000',
    youPayAtomic: '5000000',
    reason: 'eligible',
  },
  affordability: {
    affordable: true,
    balanceAtomic: '25000000',
    outstandingAtomic: '0',
    shortfallAtomic: '0',
  },
  launch: { mode: 'kash_and_x' as const, poster: 'account' as const },
  blockers: [FIXTURE_MARKET_REQUEST_BLOCKER],
  submittable: false,
  quotedAt: '2026-11-21T09:09:00.000Z',
};

export const FIXTURE_MARKET_REQUEST_SUBMISSION = {
  requestId: FIXTURE_MARKET_REQUEST_SUMMARY.id,
  generation: 1,
  status: 'submitted' as const,
  feePayer: 'sponsor' as const,
  sponsored: true,
  sponsoredAmountAtomic: '15000000',
  contributionAmountAtomic: '5000000',
  sponsorshipReason: 'eligible',
  launch: { mode: 'kash_and_x' as const, poster: 'account' as const },
};

export const FIXTURE_MARKET_REQUEST_WITHDRAWAL = {
  id: FIXTURE_MARKET_REQUEST_SUMMARY.id,
  status: 'withdrawn' as const,
};

export const FIXTURE_MARKET_REQUEST_SUBMIT_BODY = {
  expectedSponsoredAtomic: '15000000',
  expectedYouPayAtomic: '5000000',
  launch: 'auto' as const,
};

// -----------------------------------------------------------------
// A user key's own money: `/v1/withdrawals`, `/v1/deposits`, the
// account-secret rotation and a key issued with a webhook URL. Shapes copied
// from the API's own schemas.
// -----------------------------------------------------------------

/** A withdrawal asked for in the Kash app, still queued. */
export const FIXTURE_USER_WITHDRAWAL_APP = {
  withdrawalId: '00000000-0000-4000-8000-0000000000f1',
  amountAtomic: '5000000',
  deliveredAmountAtomic: null,
  minimumDeliveredAtomic: null,
  destination: SOLANA_DESTINATION,
  channel: 'app' as const,
  apiKeyPrefix: null,
  route: 'solana_transfer' as const,
  status: 'pending' as const,
  transactionHash: null,
  destinationTransactionHash: null,
  errorCode: null,
  errorMessage: null,
  createdAt: '2026-12-20T10:00:00.000Z',
  completedAt: null,
  failedAt: null,
};

/** A key's withdrawal to Base through the bridge, delivered. */
export const FIXTURE_USER_WITHDRAWAL_USER_API_COMPLETED = {
  ...FIXTURE_USER_WITHDRAWAL_APP,
  withdrawalId: '00000000-0000-4000-8000-0000000000f2',
  destination: { network: 'base' as const, address: '0x' + 'c'.repeat(40) },
  minimumDeliveredAtomic: '4980000',
  channel: 'user_api' as const,
  apiKeyPrefix: 'kash_live_a1b2c3d4',
  route: 'relay_bridge' as const,
  status: 'completed' as const,
  transactionHash: SOLANA_SIGNATURE,
  destinationTransactionHash: ARC_TX_HASH,
  completedAt: '2026-12-20T10:02:00.000Z',
};

/** A bridged withdrawal whose bridge failed and refunded the account. */
export const FIXTURE_USER_WITHDRAWAL_REFUNDED = {
  ...FIXTURE_USER_WITHDRAWAL_USER_API_COMPLETED,
  status: 'cancelled' as const,
  destinationTransactionHash: null,
  errorCode: 'bridge_refunded' as const,
  errorMessage: 'The bridge failed; the USDC came back to the account.',
  completedAt: null,
  failedAt: '2026-12-20T10:05:00.000Z',
};

export const FIXTURE_CREATE_WITHDRAWAL_BODY = {
  amountAtomic: '5000000',
  destination: { network: 'base' as const, address: '0x' + 'c'.repeat(40) },
};

export const FIXTURE_WITHDRAWAL_QUOTE_QUERY = {
  amountAtomic: '5000000',
  network: 'base' as const,
  address: '0x' + 'c'.repeat(40),
};

/** A quote the create would accept, through the bridge. */
export const FIXTURE_WITHDRAWAL_QUOTE = {
  route: 'relay_bridge' as const,
  amountAtomic: '5000000',
  maxNetworkFeeAtomic: '10000',
  maxBridgeCostAtomic: '10000',
  minimumDeliveredAtomic: '4980000',
  availableAtomic: '22500000',
  dailyRemainingAtomic: '1000000000',
  networks: ['solana' as const, 'base' as const],
  refusal: null,
};

/** A quote whose amount has no terms: the bounds are null, the refusal says why. */
export const FIXTURE_WITHDRAWAL_QUOTE_REFUSED = {
  ...FIXTURE_WITHDRAWAL_QUOTE,
  amountAtomic: '1000000',
  maxNetworkFeeAtomic: null,
  maxBridgeCostAtomic: null,
  minimumDeliveredAtomic: null,
  refusal: {
    code: 'WITHDRAWAL_BELOW_MINIMUM',
    detail: 'The smallest withdrawal through the bridge is 2 USDC.',
  },
};

export const FIXTURE_DEPOSIT = {
  depositId: '00000000-0000-4000-8000-0000000000f3',
  chain: 'solana' as const,
  signature: SOLANA_SIGNATURE,
  senderAddress: SOLANA_DESTINATION.address,
  asset: 'USDC' as const,
  amountAtomic: '25000000',
  blockTime: '2026-12-20T10:00:00.000Z',
  detectedAt: '2026-12-20T10:00:20.000Z',
};

export const FIXTURE_DEPOSITS_META = {
  ...FIXTURE_META,
  depositsCheckedAt: '2026-12-20T10:00:30.000Z',
};

export const FIXTURE_ROTATE_ACCOUNT_SECRET_BODY = {
  accountSecret: FIXTURE_ACCOUNT_SECRET,
  newAccountSecret: 'Nw4_pQ7-rS1tU2vW3xY4zA5bC6dE7fG8hI9jK0lM1nO',
};

export const FIXTURE_ACCOUNT_SECRET_ROTATION = {
  signupId: FIXTURE_ACCOUNT_SIGNUP.signupId,
  rotatedAt: '2026-12-20T10:00:00.000Z',
};

export const FIXTURE_ACCOUNT_KEY_REQUEST_WITH_WEBHOOK_BODY = {
  ...FIXTURE_ACCOUNT_KEY_REQUEST_BODY,
  webhookUrl: 'https://agent.example.com/kash/webhooks',
};

/** A key issued with a webhook URL: its signing secret, returned once. */
export const FIXTURE_ISSUED_ACCOUNT_KEY_WITH_WEBHOOK = {
  ...FIXTURE_ISSUED_ACCOUNT_KEY,
  webhookSecret: 'whsec_' + 'A'.repeat(43),
};

// -----------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------

function expectAccepts<T>(schema: z.ZodType<T>, sample: unknown, label: string): void {
  const result = schema.safeParse(sample);
  expect(
    result.success,
    `${label} schema rejected the canonical fixture:\n${formatErr(result)}`
  ).toBe(true);
}

function formatErr(result: ReturnType<z.ZodType['safeParse']>): string {
  if (result.success) return '';
  return result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
}

// -----------------------------------------------------------------
// Tests
// -----------------------------------------------------------------

describe('wire-shape parity: SDK schemas accept canonical API responses', () => {
  it('MarketResource', () => {
    expectAccepts(MarketResourceSchema, FIXTURE_MARKET, 'MarketResource');
  });

  it('MarketResource keeps tradeable and notTradeableReason through the parse', () => {
    // Zod strips undeclared keys, so before the SDK declared these fields a
    // parsed market silently lost them.
    const parsed = MarketResourceSchema.parse(FIXTURE_MARKET_CANCELLED);
    expect(parsed.status).toBe('ACTIVE');
    expect(parsed.tradeable).toBe(false);
    expect(parsed.notTradeableReason).toBe('cancelled');
  });

  it('MarketResource from an API deployment older than tradeable still parses', () => {
    const { tradeable: _t, notTradeableReason: _r, ...older } = FIXTURE_MARKET;
    const parsed = MarketResourceSchema.parse(older);
    expect('tradeable' in parsed).toBe(false);
  });

  it('MarketResource keeps a reason this SDK does not know rather than refusing the market', () => {
    const parsed = MarketResourceSchema.parse({
      ...FIXTURE_MARKET_CANCELLED,
      notTradeableReason: 'paused',
    });
    expect(parsed.notTradeableReason).toBe('paused');
  });

  it('ListMarketsResponse', () => {
    expectAccepts(
      ListMarketsResponseSchema,
      {
        data: [FIXTURE_MARKET],
        pagination: { cursor: null, hasMore: false, limit: 20 },
        _meta: FIXTURE_META,
      },
      'ListMarketsResponse'
    );
  });

  it('GetMarketResponse', () => {
    expectAccepts(
      GetMarketResponseSchema,
      { market: FIXTURE_MARKET, data: FIXTURE_MARKET, _meta: FIXTURE_META },
      'GetMarketResponse'
    );
  });

  it('PredictionResource', () => {
    expectAccepts(PredictionResourceSchema, FIXTURE_PREDICTION, 'PredictionResource');
  });

  it('ListPredictionsResponse', () => {
    expectAccepts(
      ListPredictionsResponseSchema,
      {
        data: [FIXTURE_PREDICTION],
        pagination: { cursor: 'cur-1', hasMore: true, limit: 50 },
        _meta: FIXTURE_META,
      },
      'ListPredictionsResponse'
    );
  });

  it('CreateTradeBody', () => {
    expectAccepts(
      CreateTradeBodySchema,
      {
        marketId: FIXTURE_TRADE.marketId,
        outcomeIndex: 0,
        amount: '100',
        side: 'buy' as const,
      },
      'CreateTradeBody'
    );
  });

  it('TradeResource', () => {
    expectAccepts(TradeResourceSchema, FIXTURE_TRADE, 'TradeResource');
  });

  it('CreateTradeCreatedResponse (201 envelope)', () => {
    expectAccepts(
      CreateTradeCreatedResponseSchema,
      {
        trade: FIXTURE_TRADE,
        data: FIXTURE_TRADE,
        _meta: { ...FIXTURE_META, idempotent: false },
      },
      'CreateTradeCreatedResponse'
    );
  });

  it('CreateTradeAcceptedResponse (202 confirmation envelope)', () => {
    const t = { ...FIXTURE_TRADE, status: 'pending_confirmation' as const };
    expectAccepts(
      CreateTradeAcceptedResponseSchema,
      {
        trade: t,
        data: t,
        confirmation: { token: 'a'.repeat(48), expiresAt: '2026-04-30T12:30:00.000Z' },
        _meta: { ...FIXTURE_META, idempotent: false },
      },
      'CreateTradeAcceptedResponse'
    );
  });

  it('ConfirmTradeResponse', () => {
    expectAccepts(
      ConfirmTradeResponseSchema,
      { trade: FIXTURE_TRADE, data: FIXTURE_TRADE, _meta: FIXTURE_META },
      'ConfirmTradeResponse'
    );
  });

  it('GetTradeResponse', () => {
    expectAccepts(
      GetTradeResponseSchema,
      { trade: FIXTURE_TRADE, data: FIXTURE_TRADE, _meta: FIXTURE_META },
      'GetTradeResponse'
    );
  });

  it('ListTradesResponse', () => {
    expectAccepts(
      ListTradesResponseSchema,
      {
        data: [FIXTURE_TRADE],
        pagination: { cursor: 'opaque', hasMore: true, limit: 20 },
        _meta: FIXTURE_META,
      },
      'ListTradesResponse'
    );
  });

  it('TraceEvent (intent)', () => {
    expectAccepts(TraceEventSchema, FIXTURE_TRACE_EVENT_INTENT, 'TraceEvent');
  });

  it('TraceEvent (executed)', () => {
    expectAccepts(TraceEventSchema, FIXTURE_TRACE_EVENT_EXECUTED, 'TraceEvent');
  });

  it('TraceResource', () => {
    expectAccepts(TraceResourceSchema, FIXTURE_TRACE, 'TraceResource');
  });

  it('GetTraceResponse', () => {
    expectAccepts(
      GetTraceResponseSchema,
      { trace: FIXTURE_TRACE, data: FIXTURE_TRACE, _meta: FIXTURE_META },
      'GetTraceResponse'
    );
  });

  it('PositionResource', () => {
    expectAccepts(PositionResourceSchema, FIXTURE_POSITION, 'PositionResource');
  });

  it('PositionsResponse', () => {
    expectAccepts(
      PositionsResponseSchema,
      { data: [FIXTURE_POSITION], _meta: FIXTURE_META },
      'PositionsResponse'
    );
  });

  it('PortfolioSummaryResponse', () => {
    const summary = {
      smartAccountAddress: '0xabc',
      activePositions: 3,
      totalCostBasisAtomic: '12345678',
    };
    expectAccepts(
      PortfolioSummaryResponseSchema,
      { portfolio: summary, data: summary, _meta: FIXTURE_META },
      'PortfolioSummaryResponse'
    );
  });

  it('QuoteResponse (buy)', () => {
    expectAccepts(
      QuoteResponseSchema,
      {
        quote: FIXTURE_QUOTE_BUY,
        market: FIXTURE_QUOTE_MARKET_SUMMARY,
        units: FIXTURE_UNITS,
        _meta: FIXTURE_META,
      },
      'QuoteResponse (buy)'
    );
  });

  it('QuoteResponse (sell)', () => {
    expectAccepts(
      QuoteResponseSchema,
      {
        quote: FIXTURE_QUOTE_SELL,
        market: FIXTURE_QUOTE_MARKET_SUMMARY,
        units: FIXTURE_UNITS,
        _meta: FIXTURE_META,
      },
      'QuoteResponse (sell)'
    );
  });

  it('AccountUsage', () => {
    expectAccepts(AccountUsageSchema, FIXTURE_ACCOUNT_USAGE, 'AccountUsage');
  });

  it('AccountUsageResponse', () => {
    expectAccepts(
      AccountUsageResponseSchema,
      { data: FIXTURE_ACCOUNT_USAGE, _meta: FIXTURE_META },
      'AccountUsageResponse'
    );
  });

  it('WebhookEventResource', () => {
    expectAccepts(WebhookEventResourceSchema, FIXTURE_WEBHOOK_EVENT, 'WebhookEventResource');
  });

  it('ListWebhookEventsResponse', () => {
    expectAccepts(
      ListWebhookEventsResponseSchema,
      {
        data: [FIXTURE_WEBHOOK_EVENT],
        pagination: { cursor: 'cur-1', hasMore: true, limit: 25 },
        _meta: FIXTURE_META,
      },
      'ListWebhookEventsResponse'
    );
  });

  it('TradeCompletedPayload', () => {
    expectAccepts(
      TradeCompletedPayloadSchema,
      FIXTURE_TRADE_COMPLETED_PAYLOAD,
      'TradeCompletedPayload'
    );
  });

  it('TradeFailedPayload', () => {
    expectAccepts(TradeFailedPayloadSchema, FIXTURE_TRADE_FAILED_PAYLOAD, 'TradeFailedPayload');
  });

  it('TradeConfirmationRequiredPayload', () => {
    expectAccepts(
      TradeConfirmationRequiredPayloadSchema,
      FIXTURE_TRADE_CONFIRMATION_REQUIRED_PAYLOAD,
      'TradeConfirmationRequiredPayload'
    );
  });

  it('WebhookEvent (trade.completed envelope)', () => {
    expectAccepts(
      WebhookEventSchema,
      FIXTURE_WEBHOOK_EVENT_TRADE_COMPLETED,
      'WebhookEvent (trade.completed)'
    );
  });

  it('WebhookEvent (trade.failed envelope)', () => {
    expectAccepts(
      WebhookEventSchema,
      FIXTURE_WEBHOOK_EVENT_TRADE_FAILED,
      'WebhookEvent (trade.failed)'
    );
  });

  it('WebhookEvent (trade.confirmation-required envelope)', () => {
    expectAccepts(
      WebhookEventSchema,
      FIXTURE_WEBHOOK_EVENT_TRADE_CONFIRMATION_REQUIRED,
      'WebhookEvent (trade.confirmation-required)'
    );
  });

  it.each(PARTNER_WEBHOOK_FIXTURE_TYPES)('WebhookEvent (%s envelope)', (type) => {
    expectAccepts(WebhookEventSchema, partnerWebhookEnvelope(type), `WebhookEvent (${type})`);
  });

  it('ConfirmTradeBody', () => {
    expectAccepts(ConfirmTradeBodySchema, { token: 'a'.repeat(48) }, 'ConfirmTradeBody');
  });

  it('RedeliverWebhookResponse (full envelope)', () => {
    const ev = {
      id: '00000000-0000-0000-0000-000000000050',
      eventType: 'trade.completed',
      apiKeyId: '00000000-0000-0000-0000-000000000060',
      tradeRequestId: '00000000-0000-0000-0000-000000000010',
      emittedAt: '2026-04-30T12:00:00.000Z',
      lastDeliveredAt: '2026-04-30T12:01:00.000Z',
      deliveryAttempts: 1,
    };
    expectAccepts(
      RedeliverWebhookResponseSchema,
      { event: ev, data: ev, _meta: { ...FIXTURE_META, message: 'Replay queued.' } },
      'RedeliverWebhookResponse'
    );
  });

  it('RotateWebhookSecretResponse (full envelope)', () => {
    const secret = {
      secret: `whsec_${'a'.repeat(32)}`,
      rotatedAt: '2026-04-30T12:00:00.000Z',
      previousRetainedUntil: '2026-05-07T12:00:00.000Z',
    };
    expectAccepts(
      RotateWebhookSecretResponseSchema,
      {
        webhookSecret: secret,
        data: secret,
        _meta: { ...FIXTURE_META, message: 'Webhook secret rotated.' },
      },
      'RotateWebhookSecretResponse'
    );
  });
});

describe('wire-shape parity: partner REST resources', () => {
  it('PartnerAccountResource (active and provisioning)', () => {
    expectAccepts(PartnerAccountResourceSchema, FIXTURE_PARTNER_ACCOUNT, 'PartnerAccountResource');
    expectAccepts(
      PartnerAccountResourceSchema,
      FIXTURE_PARTNER_ACCOUNT_PROVISIONING,
      'PartnerAccountResource (provisioning)'
    );
  });

  it('GetPartnerAccountResponse', () => {
    expectAccepts(
      GetPartnerAccountResponseSchema,
      { account: FIXTURE_PARTNER_ACCOUNT, data: FIXTURE_PARTNER_ACCOUNT, _meta: FIXTURE_META },
      'GetPartnerAccountResponse'
    );
  });

  it('WritePartnerAccountResponse', () => {
    expectAccepts(
      WritePartnerAccountResponseSchema,
      {
        account: FIXTURE_PARTNER_ACCOUNT_PROVISIONING,
        data: FIXTURE_PARTNER_ACCOUNT_PROVISIONING,
        _meta: { ...FIXTURE_META, idempotent: false },
      },
      'WritePartnerAccountResponse'
    );
  });

  it('ListPartnerAccountsResponse', () => {
    expectAccepts(
      ListPartnerAccountsResponseSchema,
      {
        data: [FIXTURE_PARTNER_ACCOUNT],
        pagination: { cursor: null, hasMore: false, limit: 20 },
        _meta: FIXTURE_META,
      },
      'ListPartnerAccountsResponse'
    );
  });

  it('CreatePartnerAccountBody and UpdatePartnerAccountBody', () => {
    expectAccepts(
      CreatePartnerAccountBodySchema,
      FIXTURE_CREATE_PARTNER_ACCOUNT_BODY,
      'CreatePartnerAccountBody'
    );
    expectAccepts(
      UpdatePartnerAccountBodySchema,
      { destination: SOLANA_DESTINATION, country: 'FR' },
      'UpdatePartnerAccountBody'
    );
  });

  it('PartnerWithdrawalResource (pending and completed)', () => {
    expectAccepts(
      PartnerWithdrawalResourceSchema,
      FIXTURE_PARTNER_WITHDRAWAL,
      'PartnerWithdrawalResource'
    );
    expectAccepts(
      PartnerWithdrawalResourceSchema,
      FIXTURE_PARTNER_WITHDRAWAL_COMPLETED,
      'PartnerWithdrawalResource (completed)'
    );
  });

  it('withdrawal envelopes: get, create and list', () => {
    expectAccepts(
      GetPartnerWithdrawalResponseSchema,
      {
        withdrawal: FIXTURE_PARTNER_WITHDRAWAL,
        data: FIXTURE_PARTNER_WITHDRAWAL,
        _meta: FIXTURE_META,
      },
      'GetPartnerWithdrawalResponse'
    );
    expectAccepts(
      CreatePartnerWithdrawalResponseSchema,
      {
        withdrawal: FIXTURE_PARTNER_WITHDRAWAL,
        data: FIXTURE_PARTNER_WITHDRAWAL,
        _meta: { ...FIXTURE_META, idempotent: false },
      },
      'CreatePartnerWithdrawalResponse'
    );
    expectAccepts(
      ListPartnerWithdrawalsResponseSchema,
      {
        data: [FIXTURE_PARTNER_WITHDRAWAL_COMPLETED],
        pagination: { cursor: 'cur-1', hasMore: true, limit: 1 },
        _meta: FIXTURE_META,
      },
      'ListPartnerWithdrawalsResponse'
    );
  });

  it('CreatePartnerWithdrawalBody', () => {
    expectAccepts(
      CreatePartnerWithdrawalBodySchema,
      { amountAtomic: '2500000' },
      'CreatePartnerWithdrawalBody'
    );
  });

  it('PartnerWithdrawalQuote and its envelope', () => {
    expectAccepts(
      PartnerWithdrawalQuoteSchema,
      FIXTURE_PARTNER_WITHDRAWAL_QUOTE,
      'PartnerWithdrawalQuote'
    );
    expectAccepts(
      PartnerWithdrawalQuoteResponseSchema,
      {
        quote: FIXTURE_PARTNER_WITHDRAWAL_QUOTE,
        data: FIXTURE_PARTNER_WITHDRAWAL_QUOTE,
        _meta: FIXTURE_META,
      },
      'PartnerWithdrawalQuoteResponse'
    );
  });

  it('BalanceResource and GetBalanceResponse', () => {
    expectAccepts(BalanceResourceSchema, FIXTURE_BALANCE, 'BalanceResource');
    expectAccepts(
      GetBalanceResponseSchema,
      { balance: FIXTURE_BALANCE, data: FIXTURE_BALANCE, _meta: FIXTURE_META },
      'GetBalanceResponse'
    );
  });

  it('a status, network or field this SDK does not know parses and is kept or stripped', () => {
    const newer = PartnerWithdrawalResourceSchema.parse({
      ...FIXTURE_PARTNER_WITHDRAWAL,
      status: 'reversing',
      destination: { network: 'base', address: '0x' + 'd'.repeat(40) },
      feeAtomic: '1000',
    });

    expect(newer.status).toBe('reversing');
    expect(newer.destination.network).toBe('base');
    expect(newer).not.toHaveProperty('feeAtomic');
    expect(
      PartnerAccountResourceSchema.parse({ ...FIXTURE_PARTNER_ACCOUNT, status: 'frozen' }).status
    ).toBe('frozen');
  });

  it('request bodies stay strict: a mistyped key fails client-side', () => {
    expect(
      CreatePartnerAccountBodySchema.safeParse({
        ...FIXTURE_CREATE_PARTNER_ACCOUNT_BODY,
        emial: 'x',
      }).success
    ).toBe(false);
    expect(CreatePartnerWithdrawalBodySchema.safeParse({ amountAtomic: 2500000 }).success).toBe(
      false
    );
    expect(CreatePartnerWithdrawalBodySchema.safeParse({ amountAtomic: '0' }).success).toBe(false);
  });
});

describe('wire-shape parity: partner withdrawal fee disclosure (optional)', () => {
  it('parses and keeps the fee fields', () => {
    const quote = PartnerWithdrawalQuoteSchema.parse(FIXTURE_PARTNER_WITHDRAWAL_QUOTE);
    expect([quote.networkFeeAtomic, quote.networkFeeEstimated, quote.totalDebitAtomic]).toEqual([
      '10000',
      true,
      '2510000',
    ]);
    expect(
      PartnerWithdrawalResourceSchema.parse(FIXTURE_PARTNER_WITHDRAWAL_COMPLETED).networkFeeAtomic
    ).toBe('8000');
    expect(
      PartnerWithdrawalResourceSchema.parse(FIXTURE_PARTNER_WITHDRAWAL).networkFeeAtomic
    ).toBeNull();
  });

  it('an API release without fee disclosure still parses, the fields absent', () => {
    const {
      networkFeeAtomic: _f,
      networkFeeEstimated: _e,
      totalDebitAtomic: _t,
      ...olderQuote
    } = FIXTURE_PARTNER_WITHDRAWAL_QUOTE;
    const quote = PartnerWithdrawalQuoteSchema.parse(olderQuote);
    expect(quote.networkFeeAtomic).toBeUndefined();
    expect(quote.totalDebitAtomic).toBeUndefined();

    const { networkFeeAtomic: _w, ...olderWithdrawal } = FIXTURE_PARTNER_WITHDRAWAL_COMPLETED;
    expect(PartnerWithdrawalResourceSchema.parse(olderWithdrawal).networkFeeAtomic).toBeUndefined();
  });

  it('a present fee must still be an atomic integer string', () => {
    expect(
      PartnerWithdrawalQuoteSchema.safeParse({
        ...FIXTURE_PARTNER_WITHDRAWAL_QUOTE,
        networkFeeAtomic: '0.01',
      }).success
    ).toBe(false);
    expect(
      PartnerWithdrawalResourceSchema.safeParse({
        ...FIXTURE_PARTNER_WITHDRAWAL_COMPLETED,
        networkFeeAtomic: 8000,
      }).success
    ).toBe(false);
  });
});

describe('wire-shape parity: market conversations', () => {
  it('start and send envelopes', () => {
    expectAccepts(
      StartMarketConversationResponseSchema,
      {
        conversation: FIXTURE_MARKET_CONVERSATION,
        data: FIXTURE_MARKET_CONVERSATION,
        _meta: { ...FIXTURE_META, idempotent: false },
      },
      'StartMarketConversationResponse'
    );
    expectAccepts(
      SendMarketConversationMessageResponseSchema,
      {
        message: FIXTURE_MARKET_CONVERSATION_MESSAGE,
        data: FIXTURE_MARKET_CONVERSATION_MESSAGE,
        _meta: { ...FIXTURE_META, idempotent: false },
      },
      'SendMarketConversationMessageResponse'
    );
  });

  it('state: queued with a message, and idle before any message', () => {
    expectAccepts(
      GetMarketConversationResponseSchema,
      {
        conversation: FIXTURE_MARKET_CONVERSATION_STATE,
        data: FIXTURE_MARKET_CONVERSATION_STATE,
        _meta: FIXTURE_META,
      },
      'GetMarketConversationResponse'
    );
    expectAccepts(
      MarketConversationStateSchema,
      {
        ...FIXTURE_MARKET_CONVERSATION_STATE,
        status: 'idle',
        queuePosition: null,
        estimatedWaitSeconds: null,
        latestMessage: null,
      },
      'MarketConversationState (no message)'
    );
  });

  it('list and transcript envelopes, including the last page that keeps its position', () => {
    expectAccepts(
      ListMarketConversationsResponseSchema,
      {
        data: [FIXTURE_MARKET_CONVERSATION],
        pagination: { cursor: null, hasMore: false, limit: 20 },
        _meta: FIXTURE_META,
      },
      'ListMarketConversationsResponse'
    );
    expectAccepts(
      ListMarketConversationMessagesResponseSchema,
      {
        data: [FIXTURE_MARKET_CONVERSATION_TURN],
        pagination: { after: 'eyJ2IjoyfQ', hasMore: false, limit: 50 },
        _meta: FIXTURE_META,
      },
      'ListMarketConversationMessagesResponse'
    );
    expectAccepts(
      ListMarketConversationMessagesResponseSchema,
      { data: [], pagination: { after: null, hasMore: false, limit: 50 }, _meta: FIXTURE_META },
      'ListMarketConversationMessagesResponse (no turns)'
    );
  });

  it('the message body is strict, and a valid one parses', () => {
    expectAccepts(
      SendMarketConversationMessageBodySchema,
      FIXTURE_MARKET_CONVERSATION_MESSAGE_BODY,
      'SendMarketConversationMessageBody'
    );
    expect(
      SendMarketConversationMessageBodySchema.safeParse({ content: 'hi', contnet: 'x' }).success
    ).toBe(false);
  });

  it('a turn revision must be a positive integer', () => {
    expect(
      MarketConversationTurnSchema.safeParse({ ...FIXTURE_MARKET_CONVERSATION_TURN, revision: 0 })
        .success
    ).toBe(false);
  });
});

describe('wire-shape parity: market requests', () => {
  it('RD-01: the detail, quote, submit, withdraw and list envelopes parse', () => {
    expectAccepts(
      GetMarketRequestResponseSchema,
      { marketRequest: FIXTURE_MARKET_REQUEST, data: FIXTURE_MARKET_REQUEST, _meta: FIXTURE_META },
      'GetMarketRequestResponse'
    );
    expectAccepts(
      GetMarketRequestQuoteResponseSchema,
      {
        quote: FIXTURE_MARKET_REQUEST_QUOTE,
        data: FIXTURE_MARKET_REQUEST_QUOTE,
        _meta: FIXTURE_META,
      },
      'GetMarketRequestQuoteResponse'
    );
    expectAccepts(
      SubmitMarketRequestResponseSchema,
      {
        submission: FIXTURE_MARKET_REQUEST_SUBMISSION,
        data: FIXTURE_MARKET_REQUEST_SUBMISSION,
        _meta: { ...FIXTURE_META, idempotent: false },
      },
      'SubmitMarketRequestResponse'
    );
    expectAccepts(
      WithdrawMarketRequestResponseSchema,
      {
        marketRequest: FIXTURE_MARKET_REQUEST_WITHDRAWAL,
        data: FIXTURE_MARKET_REQUEST_WITHDRAWAL,
        _meta: { ...FIXTURE_META, idempotent: false },
      },
      'WithdrawMarketRequestResponse'
    );
    expectAccepts(
      ListMarketRequestsResponseSchema,
      {
        data: [FIXTURE_MARKET_REQUEST_SUMMARY],
        pagination: { cursor: null, hasMore: false, limit: 20 },
        _meta: FIXTURE_META,
      },
      'ListMarketRequestsResponse'
    );
  });

  it('RD-01: a live request with its market, a parked one, and an unread quote', () => {
    expectAccepts(
      MarketRequestResourceSchema,
      {
        ...FIXTURE_MARKET_REQUEST,
        status: 'live',
        review: null,
        fee: { ...FIXTURE_MARKET_REQUEST.fee, sponsorshipStatus: 'consumed' },
        market: { id: '8e4f5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b', verified: true },
      },
      'MarketRequestResource (live)'
    );
    expectAccepts(
      MarketRequestResourceSchema,
      {
        ...FIXTURE_MARKET_REQUEST,
        status: 'approved',
        parkReason: 'insufficient_funds',
        fee: {
          payer: 'user',
          sponsoredAtomic: '0',
          youPayAtomic: '20000000',
          sponsorshipStatus: null,
        },
        cover: { ready: false, url: null },
      },
      'MarketRequestResource (parked)'
    );
    expectAccepts(
      MarketRequestQuoteSchema,
      {
        ...FIXTURE_MARKET_REQUEST_QUOTE,
        affordability: {
          affordable: null,
          balanceAtomic: null,
          outstandingAtomic: null,
          shortfallAtomic: null,
        },
        launch: null,
      },
      'MarketRequestQuote (reads failed)'
    );
    // A request no submit accepts: nothing was priced, so no cover and no balance.
    expectAccepts(
      MarketRequestQuoteSchema,
      {
        ...FIXTURE_MARKET_REQUEST_QUOTE,
        status: 'submitted',
        sponsorship: null,
        affordability: null,
        launch: null,
      },
      'MarketRequestQuote (not submittable)'
    );
  });

  it('a submittable quote must carry its sponsorship and affordability: one without them is refused', () => {
    const submittable = { ...FIXTURE_MARKET_REQUEST_QUOTE, blockers: [], submittable: true };
    // Control: the complete submittable quote parses.
    expectAccepts(MarketRequestQuoteSchema, submittable, 'MarketRequestQuote (submittable)');
    for (const [broken, missing] of [
      [{ ...submittable, sponsorship: null }, ['sponsorship']],
      [{ ...submittable, affordability: null }, ['affordability']],
      [
        { ...submittable, sponsorship: null, affordability: null },
        ['sponsorship', 'affordability'],
      ],
    ] as const) {
      const parsed = MarketRequestQuoteSchema.safeParse(broken);
      expect(parsed.success, JSON.stringify(broken)).toBe(false);
      expect(parsed.error?.issues.map((issue) => issue.path.join('.'))).toEqual(missing);
    }
    // Control: the same nulls parse when the quote is not submittable.
    expectAccepts(
      MarketRequestQuoteSchema,
      { ...submittable, submittable: false, sponsorship: null, affordability: null },
      'MarketRequestQuote (not submittable, nothing judged)'
    );
    // The discriminant is a boolean: a quote without it, or with another
    // value, is refused rather than read as either variant.
    for (const submittableValue of [undefined, 'true', 1]) {
      expect(
        MarketRequestQuoteSchema.safeParse({ ...submittable, submittable: submittableValue })
          .success,
        String(submittableValue)
      ).toBe(false);
    }
    // The envelope the client parses refuses it too, so a broken answer is a
    // parse error, never a blocked submit.
    expect(
      GetMarketRequestQuoteResponseSchema.safeParse({ quote: submittable, _meta: FIXTURE_META })
        .success
    ).toBe(true);
    expect(
      GetMarketRequestQuoteResponseSchema.safeParse({
        quote: { ...submittable, sponsorship: null },
        _meta: FIXTURE_META,
      }).success
    ).toBe(false);
  });

  it('SDK-02: a status, park reason, launch or payer added later parses as its string', () => {
    const later = MarketRequestResourceSchema.parse({
      ...FIXTURE_MARKET_REQUEST,
      status: 'a_status_added_later',
      parkReason: 'a_reason_added_later',
      fee: { ...FIXTURE_MARKET_REQUEST.fee, payer: 'org', sponsorshipStatus: 'expired' },
    });
    expect(later.status).toBe('a_status_added_later');
    expect(later.parkReason).toBe('a_reason_added_later');
    expect(later.fee?.payer).toBe('org');
    const quote = MarketRequestQuoteSchema.parse({
      ...FIXTURE_MARKET_REQUEST_QUOTE,
      launch: { mode: 'kash_and_threads', poster: 'partner' },
    });
    expect(quote.launch).toEqual({ mode: 'kash_and_threads', poster: 'partner' });
    // Control: the open enum still refuses what is not a status at all.
    expect(
      MarketRequestResourceSchema.safeParse({ ...FIXTURE_MARKET_REQUEST, status: '' }).success
    ).toBe(false);
    expect(
      MarketRequestResourceSchema.safeParse({ ...FIXTURE_MARKET_REQUEST, status: 7 }).success
    ).toBe(false);
  });

  it('amounts are digit strings: a decimal, a negative or a number is refused', () => {
    for (const bad of ['20.5', '-1', 20000000, '', '1e6']) {
      expect(
        MarketRequestQuoteSchema.safeParse({ ...FIXTURE_MARKET_REQUEST_QUOTE, seedAtomic: bad })
          .success,
        String(bad)
      ).toBe(false);
    }
  });

  it('the submit body is strict: a launch extra or an unknown launch is refused', () => {
    expectAccepts(SubmitMarketRequestBodySchema, FIXTURE_MARKET_REQUEST_SUBMIT_BODY, 'SubmitBody');
    expectAccepts(SubmitMarketRequestBodySchema, {}, 'SubmitBody (empty)');
    for (const bad of [
      { announceOnCreation: true },
      { customAnnouncementText: 'gm' },
      { launch: 'kash_and_threads' },
      { expectedYouPayAtomic: '5.0' },
    ]) {
      expect(SubmitMarketRequestBodySchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe('wire-shape parity: account self-service reads (AS-63)', () => {
  it('AccountResource, with and without a wallet', () => {
    expectAccepts(AccountResourceSchema, FIXTURE_ACCOUNT_RESOURCE, 'AccountResource');
    expectAccepts(
      AccountResourceSchema,
      { ...FIXTURE_ACCOUNT_RESOURCE, depositAddress: null, usdcTokenAccount: null },
      'AccountResource (no wallet yet)'
    );
  });

  it('GetAccountResponse', () => {
    expectAccepts(
      GetAccountResponseSchema,
      { data: FIXTURE_ACCOUNT_RESOURCE, _meta: FIXTURE_META },
      'GetAccountResponse'
    );
  });

  it('AccountKey and ListAccountKeysResponse', () => {
    expectAccepts(AccountKeySchema, FIXTURE_ACCOUNT_KEY, 'AccountKey');
    expectAccepts(
      ListAccountKeysResponseSchema,
      { data: [FIXTURE_ACCOUNT_KEY], pagination: FIXTURE_ACCOUNT_PAGINATION, _meta: FIXTURE_META },
      'ListAccountKeysResponse'
    );
  });

  it('AccountSecurityEvent and ListAccountSecurityEventsResponse', () => {
    expectAccepts(
      AccountSecurityEventSchema,
      FIXTURE_ACCOUNT_SECURITY_EVENT,
      'AccountSecurityEvent'
    );
    expectAccepts(
      ListAccountSecurityEventsResponseSchema,
      {
        data: [FIXTURE_ACCOUNT_SECURITY_EVENT, FIXTURE_ACCOUNT_SECURITY_EVENT_KEY_GONE],
        pagination: FIXTURE_ACCOUNT_PAGINATION,
        _meta: FIXTURE_META,
      },
      'ListAccountSecurityEventsResponse'
    );
  });
});

describe('wire-shape parity: agent sign-up and the account-secret routes (AS-63)', () => {
  it('CreateAccountResponse', () => {
    expectAccepts(
      CreateAccountResponseSchema,
      { data: FIXTURE_ACCOUNT_SIGNUP, _meta: FIXTURE_WRITE_META },
      'CreateAccountResponse'
    );
  });

  it('IssueAccountKeyResponse and RecoverAccountKeyResponse', () => {
    expectAccepts(IssuedAccountKeySchema, FIXTURE_ISSUED_ACCOUNT_KEY, 'IssuedAccountKey');
    expectAccepts(
      IssueAccountKeyResponseSchema,
      { data: FIXTURE_ISSUED_ACCOUNT_KEY, _meta: FIXTURE_WRITE_META },
      'IssueAccountKeyResponse'
    );
    expectAccepts(RecoveredAccountKeySchema, FIXTURE_RECOVERED_ACCOUNT_KEY, 'RecoveredAccountKey');
    expectAccepts(
      RecoverAccountKeyResponseSchema,
      { data: FIXTURE_RECOVERED_ACCOUNT_KEY, _meta: FIXTURE_WRITE_META },
      'RecoverAccountKeyResponse'
    );
  });

  it('ReplayedAccountKeyResponse carries no key, and a replay is not an issued key', () => {
    expectAccepts(ReplayedAccountKeySchema, FIXTURE_REPLAYED_ACCOUNT_KEY, 'ReplayedAccountKey');
    expectAccepts(
      ReplayedAccountKeyResponseSchema,
      { data: FIXTURE_REPLAYED_ACCOUNT_KEY, _meta: { ...FIXTURE_META, idempotent: true } },
      'ReplayedAccountKeyResponse'
    );
    expect(IssuedAccountKeySchema.safeParse(FIXTURE_REPLAYED_ACCOUNT_KEY).success).toBe(false);
  });
});

describe("wire-shape parity: a user key's own money (AM-51)", () => {
  const withdrawals = [
    FIXTURE_USER_WITHDRAWAL_APP,
    FIXTURE_USER_WITHDRAWAL_USER_API_COMPLETED,
    FIXTURE_USER_WITHDRAWAL_REFUNDED,
  ];

  it('withdrawal envelopes: create (202 and replay), get and list', () => {
    expectAccepts(
      CreateWithdrawalResponseSchema,
      { data: FIXTURE_USER_WITHDRAWAL_APP, _meta: FIXTURE_WRITE_META },
      'CreateWithdrawalResponse'
    );
    expectAccepts(
      CreateWithdrawalResponseSchema,
      { data: FIXTURE_USER_WITHDRAWAL_APP, _meta: { ...FIXTURE_META, idempotent: true } },
      'CreateWithdrawalResponse (replay)'
    );
    for (const withdrawal of withdrawals) {
      expectAccepts(
        GetWithdrawalResponseSchema,
        { data: withdrawal, _meta: FIXTURE_META },
        `GetWithdrawalResponse (${withdrawal.status})`
      );
    }
    expectAccepts(
      ListWithdrawalsResponseSchema,
      {
        data: withdrawals,
        pagination: { cursor: 'c-2', hasMore: true, limit: 20 },
        _meta: FIXTURE_META,
      },
      'ListWithdrawalsResponse'
    );
  });

  it('a withdrawal create without the write meta is refused', () => {
    expect(
      CreateWithdrawalResponseSchema.safeParse({
        data: FIXTURE_USER_WITHDRAWAL_APP,
        _meta: FIXTURE_META,
      }).success
    ).toBe(false);
  });

  it('the channel decides the key prefix: an app withdrawal names no key', () => {
    expect(
      GetWithdrawalResponseSchema.safeParse({
        data: { ...FIXTURE_USER_WITHDRAWAL_APP, apiKeyPrefix: 'kash_live_a1b2c3d4' },
        _meta: FIXTURE_META,
      }).success
    ).toBe(false);
    // A key withdrawal whose key has since been deleted keeps its channel and
    // reads with a null prefix (review F15); a present prefix is never empty.
    expect(
      GetWithdrawalResponseSchema.safeParse({
        data: { ...FIXTURE_USER_WITHDRAWAL_USER_API_COMPLETED, apiKeyPrefix: null },
        _meta: FIXTURE_META,
      }).success
    ).toBe(true);
    expect(
      GetWithdrawalResponseSchema.safeParse({
        data: { ...FIXTURE_USER_WITHDRAWAL_USER_API_COMPLETED, apiKeyPrefix: '' },
        _meta: FIXTURE_META,
      }).success
    ).toBe(false);
  });

  it('a key withdrawal whose key no longer exists names no prefix', () => {
    expectAccepts(
      GetWithdrawalResponseSchema,
      {
        data: { ...FIXTURE_USER_WITHDRAWAL_USER_API_COMPLETED, apiKeyPrefix: null },
        _meta: FIXTURE_META,
      },
      'GetWithdrawalResponse'
    );
  });

  it('the withdrawal quote, accepted and refused, and the bodies the SDK sends', () => {
    for (const quote of [FIXTURE_WITHDRAWAL_QUOTE, FIXTURE_WITHDRAWAL_QUOTE_REFUSED]) {
      expectAccepts(
        WithdrawalQuoteResponseSchema,
        { data: quote, _meta: FIXTURE_META },
        'WithdrawalQuoteResponse'
      );
    }
    expectAccepts(
      CreateWithdrawalBodySchema,
      FIXTURE_CREATE_WITHDRAWAL_BODY,
      'CreateWithdrawalBody'
    );
    expectAccepts(
      WithdrawalQuoteParamsSchema,
      FIXTURE_WITHDRAWAL_QUOTE_QUERY,
      'WithdrawalQuoteParams'
    );
  });

  it('deposit envelopes: list with depositsCheckedAt, and get', () => {
    expectAccepts(
      ListDepositsResponseSchema,
      {
        data: [FIXTURE_DEPOSIT],
        pagination: { cursor: null, hasMore: false, limit: 20 },
        _meta: FIXTURE_DEPOSITS_META,
      },
      'ListDepositsResponse'
    );
    expectAccepts(
      ListDepositsResponseSchema,
      {
        data: [],
        pagination: { cursor: null, hasMore: false, limit: 20 },
        _meta: { ...FIXTURE_META, depositsCheckedAt: null },
      },
      'ListDepositsResponse (history not read yet)'
    );
    expectAccepts(
      GetDepositResponseSchema,
      { data: FIXTURE_DEPOSIT, _meta: FIXTURE_META },
      'GetDepositResponse'
    );
  });

  it('the secret rotation answer, and a key issued with its webhook secret', () => {
    expectAccepts(
      RotateAccountSecretResponseSchema,
      { data: FIXTURE_ACCOUNT_SECRET_ROTATION, _meta: FIXTURE_WRITE_META },
      'RotateAccountSecretResponse'
    );
    expectAccepts(
      IssueAccountKeyResponseSchema,
      { data: FIXTURE_ISSUED_ACCOUNT_KEY_WITH_WEBHOOK, _meta: FIXTURE_WRITE_META },
      'IssueAccountKeyResponse (webhookSecret)'
    );
    expectAccepts(
      RecoverAccountKeyResponseSchema,
      {
        data: { ...FIXTURE_ISSUED_ACCOUNT_KEY_WITH_WEBHOOK, revokedCount: 1 },
        _meta: FIXTURE_WRITE_META,
      },
      'RecoverAccountKeyResponse (webhookSecret)'
    );
  });
});
