/**
 * `marketRequests`: the five `/v1/market-requests*` routes through the SDK's
 * own transport (mocked `fetch`): paths, headers, bodies, the replay flag
 * from the header, account forwarding, client-side refusals, the error class
 * of each route code and the submit-blocked guard. Scenario ids are the
 * api-market-submit tracker's (SDK-01, SDK-02, RD-01).
 *
 * Mutations: drop `...accountOverrides(rest)` in `submit`
 * (`src/clients/market-requests.ts`) -> "SDK-01: the caller's key and account
 * are sent as given"; drop `withResponse: true` in `submit` -> "SDK-01: POSTs
 * the body with a generated Idempotency-Key, and reports no replay"; drop
 * `.toLowerCase()` in `canonicalUuid` (`src/internal/request-options.ts`) ->
 * "SDK-01: get reads the request lower-cased under its id, with no account by
 * default"; `MarketRequestStatusSchema` as `z.enum` instead of `openEnum` ->
 * "SDK-02: an unknown status reaches the caller as its string"; drop the
 * per-blocker `safeParse` in `isMarketRequestSubmitBlocked`
 * (`src/market-request-guards.ts`) -> "SDK-02: false for %s" (a blocker
 * missing its message, a decimal minimum).
 */

import { describe, expect, it, vi } from 'vitest';

import {
  KashClient,
  KashConflictError,
  KashNotFoundError,
  KashRateLimitError,
  KashValidationError,
} from '../../src/index.js';
import { isMarketRequestSubmitBlocked } from '../../src/market-requests.js';
import {
  FIXTURE_MARKET_REQUEST,
  FIXTURE_MARKET_REQUEST_BLOCKER,
  FIXTURE_MARKET_REQUEST_QUOTE,
  FIXTURE_MARKET_REQUEST_SUBMISSION,
  FIXTURE_MARKET_REQUEST_SUMMARY,
  FIXTURE_MARKET_REQUEST_WITHDRAWAL,
} from '../contract/wire-shape.test.js';

import { META, WRITE_META } from './_test-utils.js';

import type { KashError } from '../../src/errors.js';

const REQUEST_ID = FIXTURE_MARKET_REQUEST.id;
const ACCOUNT = '3f2b8c1e-5d4a-4f6b-9c8d-7e6f5a4b3c2d';
const BASE = 'https://api.test.local/v1';

type Call = { readonly url: string; readonly init: RequestInit };

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function problem(status: number, code: string, extra: Record<string, unknown> = {}): Response {
  return new Response(JSON.stringify({ status, code, detail: `${code} detail`, ...extra }), {
    status,
    headers: { 'content-type': 'application/problem+json' },
  });
}

/** A client whose fetch answers from `responses` in order and records each call. */
function client(
  responses: ReadonlyArray<Response | (() => Response | Promise<Response>)>,
  config: { readonly maxRetries?: number } = {}
): { readonly kash: KashClient; readonly calls: Call[] } {
  const calls: Call[] = [];
  let i = 0;
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses[Math.min(i, responses.length - 1)];
    i += 1;
    if (next === undefined) throw new Error('no response scripted');
    return typeof next === 'function' ? next() : next.clone();
  });
  const kash = new KashClient({
    apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    baseUrl: BASE,
    fetch: fetchImpl as unknown as typeof fetch,
    maxRetries: config.maxRetries ?? 0,
    retryBaseDelayMs: 1,
    retryMaxDelayMs: 1,
    conditionalRequests: false,
  });
  return { kash, calls };
}

function headersOf(call: Call | undefined): Record<string, string> {
  return (call?.init.headers ?? {}) as Record<string, string>;
}

const detail = (): Response =>
  json({ marketRequest: FIXTURE_MARKET_REQUEST, data: FIXTURE_MARKET_REQUEST, _meta: META });

const quoted = (): Response =>
  json({ quote: FIXTURE_MARKET_REQUEST_QUOTE, data: FIXTURE_MARKET_REQUEST_QUOTE, _meta: META });

const submitted = (headers: Record<string, string> = {}): Response =>
  json(
    {
      submission: FIXTURE_MARKET_REQUEST_SUBMISSION,
      data: FIXTURE_MARKET_REQUEST_SUBMISSION,
      _meta: WRITE_META,
    },
    200,
    headers
  );

const withdrawn = (headers: Record<string, string> = {}): Response =>
  json(
    {
      marketRequest: FIXTURE_MARKET_REQUEST_WITHDRAWAL,
      data: FIXTURE_MARKET_REQUEST_WITHDRAWAL,
      _meta: WRITE_META,
    },
    200,
    headers
  );

describe('marketRequests reads', () => {
  it('SDK-01: get reads the request lower-cased under its id, with no account by default', async () => {
    const { kash, calls } = client([detail()]);

    const request = await kash.marketRequests.get(REQUEST_ID.toUpperCase());

    expect(request).toEqual(FIXTURE_MARKET_REQUEST);
    expect(calls[0]?.url).toBe(`${BASE}/market-requests/${REQUEST_ID}`);
    expect(calls[0]?.init.method).toBe('GET');
    expect(headersOf(calls[0])).not.toHaveProperty('Kash-Account');
    expect(headersOf(calls[0])).not.toHaveProperty('Idempotency-Key');
  });

  it('SDK-01: quote reads /quote and returns the quote, blockers included', async () => {
    const { kash, calls } = client([quoted()]);

    const quote = await kash.marketRequests.quote(REQUEST_ID, { account: ACCOUNT });

    expect(calls[0]?.url).toBe(`${BASE}/market-requests/${REQUEST_ID}/quote`);
    expect(headersOf(calls[0])['Kash-Account']).toBe(ACCOUNT);
    expect(quote.blockers).toEqual([FIXTURE_MARKET_REQUEST_BLOCKER]);
    expect(quote.sponsorship.youPayAtomic).toBe('5000000');
  });

  it('SDK-01: list sends cursor, limit and the conversation filter, and pages', async () => {
    const { kash, calls } = client([
      json({
        data: [FIXTURE_MARKET_REQUEST_SUMMARY],
        pagination: { cursor: 'c-2', hasMore: true, limit: 1 },
        _meta: META,
      }),
      json({ data: [], pagination: { cursor: null, hasMore: false, limit: 1 }, _meta: META }),
    ]);

    const page = await kash.marketRequests.list(
      {
        limit: 1,
        cursor: 'c-1',
        conversationId: FIXTURE_MARKET_REQUEST.conversationId.toUpperCase(),
      },
      { account: ACCOUNT }
    );

    const first = new URL(calls[0]!.url);
    expect(first.pathname).toBe('/v1/market-requests');
    expect(first.searchParams.get('cursor')).toBe('c-1');
    expect(first.searchParams.get('limit')).toBe('1');
    expect(first.searchParams.get('conversationId')).toBe(FIXTURE_MARKET_REQUEST.conversationId);
    expect(headersOf(calls[0])['Kash-Account']).toBe(ACCOUNT);
    expect(page.data).toEqual([FIXTURE_MARKET_REQUEST_SUMMARY]);

    await page.getNextPage();
    const second = new URL(calls[1]!.url);
    expect(second.searchParams.get('cursor')).toBe('c-2');
    expect(second.searchParams.get('conversationId')).toBe(FIXTURE_MARKET_REQUEST.conversationId);
    expect(headersOf(calls[1])['Kash-Account']).toBe(ACCOUNT);
  });

  it('SDK-01: list without a filter sends no conversationId', async () => {
    const { kash, calls } = client([
      json({ data: [], pagination: { cursor: null, hasMore: false, limit: 20 }, _meta: META }),
    ]);

    await kash.marketRequests.list();

    expect(new URL(calls[0]!.url).searchParams.has('conversationId')).toBe(false);
    expect(new URL(calls[0]!.url).searchParams.get('limit')).toBe('20');
  });

  it('SDK-02: an unknown status reaches the caller as its string', async () => {
    const later = { ...FIXTURE_MARKET_REQUEST, status: 'a_status_added_later' };
    const { kash } = client([json({ marketRequest: later, data: later, _meta: META })]);

    const request = await kash.marketRequests.get(REQUEST_ID);

    expect(request.status).toBe('a_status_added_later');
  });
});

describe('marketRequests.submit', () => {
  it('SDK-01: POSTs the body with a generated Idempotency-Key, and reports no replay', async () => {
    const { kash, calls } = client([submitted()]);

    const result = await kash.marketRequests.submit(REQUEST_ID, {
      expectedSponsoredAtomic: '15000000',
      expectedYouPayAtomic: '5000000',
      launch: 'kash_only',
    });

    expect(result).toEqual({
      submission: FIXTURE_MARKET_REQUEST_SUBMISSION,
      idempotentReplay: false,
    });
    expect(calls[0]?.url).toBe(`${BASE}/market-requests/${REQUEST_ID}/submit`);
    expect(calls[0]?.init.method).toBe('POST');
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      expectedSponsoredAtomic: '15000000',
      expectedYouPayAtomic: '5000000',
      launch: 'kash_only',
    });
    expect(headersOf(calls[0])['Idempotency-Key']).toMatch(/^[A-Za-z0-9_\-:.]+$/);
  });

  it('SDK-01: no body sends {}, leaving the launch to the API default', async () => {
    const { kash, calls } = client([submitted()]);

    await kash.marketRequests.submit(REQUEST_ID);

    expect(calls[0]?.init.body).toBe('{}');
  });

  it('SDK-01: a retry after a lost answer reuses the key; the replay header gives idempotentReplay', async () => {
    const { kash, calls } = client(
      [
        () => {
          throw new TypeError('fetch failed: socket hang up');
        },
        submitted({ 'idempotent-replay': 'true' }),
      ],
      { maxRetries: 2 }
    );

    const result = await kash.marketRequests.submit(REQUEST_ID, {}, { account: ACCOUNT });

    expect(calls).toHaveLength(2);
    expect(headersOf(calls[1])['Idempotency-Key']).toBe(headersOf(calls[0])['Idempotency-Key']);
    expect(headersOf(calls[1])['Kash-Account']).toBe(ACCOUNT);
    expect(result.idempotentReplay).toBe(true);
  });

  it('SDK-01: two calls carry two different generated keys', async () => {
    const { kash, calls } = client([submitted()]);

    await kash.marketRequests.submit(REQUEST_ID);
    await kash.marketRequests.submit(REQUEST_ID);

    expect(headersOf(calls[0])['Idempotency-Key']).not.toBe(headersOf(calls[1])['Idempotency-Key']);
  });

  it("SDK-01: the caller's key and account are sent as given", async () => {
    const { kash, calls } = client([submitted()]);

    await kash.marketRequests.submit(
      REQUEST_ID,
      {},
      { idempotencyKey: 'job-7:submit', account: ACCOUNT }
    );

    expect(headersOf(calls[0])['Idempotency-Key']).toBe('job-7:submit');
    expect(headersOf(calls[0])['Kash-Account']).toBe(ACCOUNT);
  });

  it.each([
    ['a launch extra', { announceOnCreation: true }],
    ['an unknown launch', { launch: 'kash_and_threads' }],
    ['a decimal price', { expectedYouPayAtomic: '5.5' }],
    ['a number price', { expectedSponsoredAtomic: 15000000 }],
  ])('SDK-01: refuses %s before sending', async (_label, body) => {
    const { kash, calls } = client([submitted()]);

    await expect(kash.marketRequests.submit(REQUEST_ID, body as never)).rejects.toBeInstanceOf(
      KashValidationError
    );
    expect(calls).toHaveLength(0);
  });
});

describe('marketRequests.withdraw', () => {
  it('SDK-01: POSTs {} with a generated key and the account', async () => {
    const { kash, calls } = client([withdrawn()]);

    const result = await kash.marketRequests.withdraw(REQUEST_ID, { account: ACCOUNT });

    expect(result).toEqual({
      marketRequest: FIXTURE_MARKET_REQUEST_WITHDRAWAL,
      idempotentReplay: false,
    });
    expect(calls[0]?.url).toBe(`${BASE}/market-requests/${REQUEST_ID}/withdraw`);
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.body).toBe('{}');
    expect(headersOf(calls[0])['Idempotency-Key']).toMatch(/^[A-Za-z0-9_\-:.]+$/);
    expect(headersOf(calls[0])['Kash-Account']).toBe(ACCOUNT);
  });
});

describe('marketRequests client-side refusals', () => {
  it.each([
    ['get', (k: KashClient) => k.marketRequests.get('../markets')],
    ['quote', (k: KashClient) => k.marketRequests.quote('not-a-uuid')],
    ['submit', (k: KashClient) => k.marketRequests.submit('%2F')],
    ['withdraw', (k: KashClient) => k.marketRequests.withdraw('')],
    ['list filter', (k: KashClient) => k.marketRequests.list({ conversationId: 'abc' })],
    ['list limit', (k: KashClient) => k.marketRequests.list({ limit: 101 })],
    ['account', (k: KashClient) => k.marketRequests.get(REQUEST_ID, { account: 'acct_1' })],
    [
      'idempotency key',
      (k: KashClient) => k.marketRequests.withdraw(REQUEST_ID, { idempotencyKey: 'a b' }),
    ],
  ])('SDK-01: %s that is malformed throws before any request', async (_label, call) => {
    const { kash, calls } = client([detail()]);

    await expect(call(kash)).rejects.toBeInstanceOf(KashValidationError);
    expect(calls).toHaveLength(0);
  });
});

describe('marketRequests errors: each route code maps to its typed class', () => {
  const cases: ReadonlyArray<
    readonly [string, number, abstract new (...args: never[]) => KashError]
  > = [
    ['MARKET_REQUEST_NOT_FOUND', 404, KashNotFoundError],
    ['MARKET_REQUEST_SUBMIT_BLOCKED', 422, KashValidationError],
    ['MARKET_REQUEST_LAUNCH_EXTRAS_UNAVAILABLE', 422, KashValidationError],
    ['MARKET_REQUEST_CONFLICT', 409, KashConflictError],
    ['MARKET_REQUEST_NOT_READY', 409, KashConflictError],
    ['MARKET_REQUEST_NOT_WRITABLE', 409, KashConflictError],
    ['MARKET_REQUEST_TEMPLATE_REFUSED', 409, KashConflictError],
    ['MARKET_REQUEST_ANNOUNCEMENT_REVIEW_REQUIRED', 409, KashConflictError],
    ['MARKET_REQUEST_LAUNCH_BOOST_EXISTS', 409, KashConflictError],
    ['MARKET_REQUEST_LAUNCH_FIXED', 409, KashConflictError],
    ['MARKET_REQUEST_NOT_WITHDRAWABLE', 409, KashConflictError],
    ['MARKET_REQUEST_CHAIN_UNSUPPORTED', 409, KashConflictError],
    ['CREATOR_WALLET_REQUIRED', 409, KashConflictError],
    ['CREATOR_X_ACCOUNT_REQUIRED', 409, KashConflictError],
    ['MARKET_CREATION_DAILY_LIMIT_REACHED', 429, KashRateLimitError],
  ];

  it.each(cases)('SDK-02: %s (%i)', async (code, status, errorClass) => {
    const { kash, calls } = client([problem(status, code)]);

    const err = await kash.marketRequests.submit(REQUEST_ID).then(
      () => undefined,
      (e: unknown) => e
    );

    expect(err).toBeInstanceOf(errorClass);
    expect((err as KashError).code).toBe(code);
    expect((err as KashError).statusCode).toBe(status);
    // None of them is retried by the SDK: the same submit is refused again.
    expect(calls).toHaveLength(1);
  });
});

describe('isMarketRequestSubmitBlocked', () => {
  async function refusal(extra: Record<string, unknown>, status = 422): Promise<unknown> {
    const { kash } = client([problem(status, 'MARKET_REQUEST_SUBMIT_BLOCKED', extra)]);
    return kash.marketRequests.submit(REQUEST_ID).then(
      () => undefined,
      (e: unknown) => e
    );
  }

  it('SDK-02: narrows extensions.blockers on a blocked submit', async () => {
    const err = await refusal({ blockers: [FIXTURE_MARKET_REQUEST_BLOCKER] });

    expect(isMarketRequestSubmitBlocked(err)).toBe(true);
    if (!isMarketRequestSubmitBlocked(err)) throw new Error('unreachable');
    expect(err.extensions.blockers[0]?.minimumAtomic).toBe('10000000');
  });

  it.each([
    ['no blockers member', {}],
    ['an empty list', { blockers: [] }],
    ['a list that is not one', { blockers: 'cover' }],
    ['a blocker missing its message', { blockers: [{ field: 'cover', code: 'cover_missing' }] }],
    [
      'a blocker with a decimal minimum',
      { blockers: [{ ...FIXTURE_MARKET_REQUEST_BLOCKER, minimumAtomic: '10.5' }] },
    ],
  ])('SDK-02: false for %s', async (_label, extra) => {
    expect(isMarketRequestSubmitBlocked(await refusal(extra))).toBe(false);
  });

  it('SDK-02: false for another code, another status, or something not an error', async () => {
    const { kash } = client([
      problem(409, 'MARKET_REQUEST_NOT_READY', { blockers: [FIXTURE_MARKET_REQUEST_BLOCKER] }),
    ]);
    const other = await kash.marketRequests.submit(REQUEST_ID).then(
      () => undefined,
      (e: unknown) => e
    );
    expect(isMarketRequestSubmitBlocked(other)).toBe(false);
    expect(
      isMarketRequestSubmitBlocked(
        await refusal({ blockers: [FIXTURE_MARKET_REQUEST_BLOCKER] }, 409)
      )
    ).toBe(false);
    expect(
      isMarketRequestSubmitBlocked({
        statusCode: 422,
        code: 'MARKET_REQUEST_SUBMIT_BLOCKED',
        extensions: { blockers: [FIXTURE_MARKET_REQUEST_BLOCKER] },
      })
    ).toBe(false);
  });
});
