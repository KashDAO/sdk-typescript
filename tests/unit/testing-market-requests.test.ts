/**
 * `@kashdao/sdk/testing`: the mock client's `marketRequests` surface.
 * Defaults are wire-shape-valid, every method the real client has exists on
 * the mock, overrides receive the call's arguments with the id lower-cased,
 * and the client-side checks match the real client's.
 */

import { describe, expect, it } from 'vitest';

import { KashValidationError } from '../../src/errors.js';
import { KashClient } from '../../src/index.js';
import {
  MarketRequestQuoteSchema,
  MarketRequestResourceSchema,
  MarketRequestSubmissionSchema,
  MarketRequestSummarySchema,
} from '../../src/schemas/market-request.js';
import {
  createMockKashClient,
  DEFAULT_MARKET_REQUEST,
  DEFAULT_MARKET_REQUEST_QUOTE,
  DEFAULT_MARKET_REQUEST_SUBMISSION,
  DEFAULT_MARKET_REQUEST_SUMMARY,
} from '../../src/testing/index.js';

const ID = DEFAULT_MARKET_REQUEST.id;
const ACCOUNT = '3f2b8c1e-5d4a-4f6b-9c8d-7e6f5a4b3c2d';

describe('testing fixtures: market request defaults are wire-shape-valid', () => {
  it.each([
    ['DEFAULT_MARKET_REQUEST_SUMMARY', MarketRequestSummarySchema, DEFAULT_MARKET_REQUEST_SUMMARY],
    ['DEFAULT_MARKET_REQUEST', MarketRequestResourceSchema, DEFAULT_MARKET_REQUEST],
    ['DEFAULT_MARKET_REQUEST_QUOTE', MarketRequestQuoteSchema, DEFAULT_MARKET_REQUEST_QUOTE],
    [
      'DEFAULT_MARKET_REQUEST_SUBMISSION',
      MarketRequestSubmissionSchema,
      DEFAULT_MARKET_REQUEST_SUBMISSION,
    ],
  ] as const)('%s', (_name, schema, value) => {
    expect(schema.safeParse(value).success).toBe(true);
  });
});

describe('createMockKashClient: market requests', () => {
  it('has every method of the real client', () => {
    const real = new KashClient({ apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' });
    const names = Object.getOwnPropertyNames(Object.getPrototypeOf(real.marketRequests))
      .filter((n) => n !== 'constructor')
      .sort();
    expect(names).toEqual(['get', 'list', 'quote', 'submit', 'waitForStatus', 'withdraw']);
    expect(Object.keys(createMockKashClient().marketRequests).sort()).toEqual(names);
  });

  it('defaults: a draft, a submittable quote, a submission, a withdrawal and a live wait', async () => {
    const { marketRequests } = createMockKashClient();

    expect((await marketRequests.list()).data).toEqual([DEFAULT_MARKET_REQUEST_SUMMARY]);
    expect(await marketRequests.get(ID)).toEqual(DEFAULT_MARKET_REQUEST);
    expect(await marketRequests.quote(ID)).toEqual(DEFAULT_MARKET_REQUEST_QUOTE);
    expect(await marketRequests.submit(ID)).toEqual({
      submission: DEFAULT_MARKET_REQUEST_SUBMISSION,
      idempotentReplay: false,
    });
    expect(await marketRequests.withdraw(ID)).toEqual({
      marketRequest: { id: ID, status: 'withdrawn' },
      idempotentReplay: false,
    });
    const seen: string[] = [];
    const live = await marketRequests.waitForStatus(ID, { onStatus: (r) => seen.push(r.status) });
    expect(live.status).toBe('live');
    expect(live.market).not.toBeNull();
    expect(MarketRequestResourceSchema.safeParse(live).success).toBe(true);
    expect(seen).toEqual(['live']);
  });

  it('overrides receive the id lower-cased, the body and the options', async () => {
    const received: unknown[] = [];
    const { marketRequests } = createMockKashClient({
      marketRequests: {
        submit: (requestId, body, opts) => {
          received.push(requestId, body, opts);
          return { submission: DEFAULT_MARKET_REQUEST_SUBMISSION, idempotentReplay: true };
        },
      },
    });

    const result = await marketRequests.submit(
      ID.toUpperCase(),
      { launch: 'kash_only' },
      { account: ACCOUNT, idempotencyKey: 'job-1:submit' }
    );

    expect(result.idempotentReplay).toBe(true);
    expect(received).toEqual([
      ID,
      { launch: 'kash_only' },
      { account: ACCOUNT, idempotencyKey: 'job-1:submit' },
    ]);
  });

  it.each([
    ['a malformed id', (m: ReturnType<typeof createMockKashClient>) => m.marketRequests.get('x')],
    [
      'a launch extra',
      (m: ReturnType<typeof createMockKashClient>) =>
        m.marketRequests.submit(ID, { announceOnCreation: true } as never),
    ],
    [
      'a malformed account',
      (m: ReturnType<typeof createMockKashClient>) =>
        m.marketRequests.withdraw(ID, { account: 'acct' }),
    ],
    [
      'a malformed conversation filter',
      (m: ReturnType<typeof createMockKashClient>) =>
        m.marketRequests.list({ conversationId: 'c' }),
    ],
    [
      'an out-of-range limit',
      (m: ReturnType<typeof createMockKashClient>) => m.marketRequests.list({ limit: 0 }),
    ],
  ])('refuses %s as the real client does', async (_label, call) => {
    await expect(call(createMockKashClient())).rejects.toBeInstanceOf(KashValidationError);
  });
});
