/**
 * `kash.withdrawals` (AM-51, SDK): quote, create with its chosen-once
 * `Idempotency-Key`, list, get and the backed-off `waitFor`, against a stubbed
 * `fetch`. Waits run on fake timers.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  KashAuthorizationError,
  KashConflictError,
  KashTimeoutError,
  KashValidationError,
} from '../../src/errors.js';
import { KashClient } from '../../src/index.js';
import {
  FINAL_WITHDRAWAL_STATUSES,
  WithdrawalResourceSchema,
  WithdrawalStatusSchema,
} from '../../src/money.js';
import { PartnerWithdrawalStatusSchema } from '../../src/schemas/partner-withdrawal.js';

import { META } from './_test-utils.js';

const WITHDRAWAL_ID = '11111111-2222-4333-8444-555555555555';
const SOLANA_ADDRESS = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';

const PENDING = {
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
  createdAt: '2026-12-20T10:00:00.000Z',
  completedAt: null,
  failedAt: null,
};
const COMPLETED = {
  ...PENDING,
  status: 'completed',
  deliveredAmountAtomic: '4990000',
  transactionHash: '5h1QxQ5vN3w3pDrCYCMWgxqbRKZCMsPzVTJgUuEDmnA8',
  destinationTransactionHash: '5h1QxQ5vN3w3pDrCYCMWgxqbRKZCMsPzVTJgUuEDmnA8',
  completedAt: '2026-12-20T10:01:00.000Z',
};
const APP_WITHDRAWAL = { ...COMPLETED, channel: 'app', apiKeyPrefix: null };
const QUOTE = {
  route: 'solana_transfer',
  amountAtomic: '5000000',
  maxNetworkFeeAtomic: '10000',
  maxBridgeCostAtomic: '0',
  minimumDeliveredAtomic: '4990000',
  availableAtomic: '22500000',
  dailyRemainingAtomic: '2500000000',
  networks: ['solana', 'base'],
  refusal: null,
};

type Call = { url: URL; method: string; headers: Headers; body: unknown };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function problem(status: number, code: string): Response {
  return new Response(JSON.stringify({ status, code, detail: `${code} detail` }), {
    status,
    headers: { 'content-type': 'application/problem+json' },
  });
}

function setup(...responses: Response[]): { kash: KashClient; calls: Call[] } {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: new URL(String(input)),
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const next = responses.shift();
    if (!next) throw new Error('no response queued');
    return next;
  });
  const kash = new KashClient({
    apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    baseUrl: 'https://api.test.local/v1',
    fetch: fetchImpl as typeof fetch,
    maxRetries: 2,
    retryBaseDelayMs: 1,
    retryMaxDelayMs: 2,
    conditionalRequests: false,
  });
  return { kash, calls };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('withdrawals.quote', () => {
  it('GETs /withdrawals/quote with the amount, network and address, and returns the quote', async () => {
    const { kash, calls } = setup(json({ data: QUOTE, _meta: META }));
    const quote = await kash.withdrawals.quote({
      amountAtomic: '5000000',
      network: 'solana',
      address: SOLANA_ADDRESS,
    });
    expect(calls[0]!.method).toBe('GET');
    expect(calls[0]!.url.pathname).toBe('/v1/withdrawals/quote');
    expect(Object.fromEntries(calls[0]!.url.searchParams)).toEqual({
      amountAtomic: '5000000',
      network: 'solana',
      address: SOLANA_ADDRESS,
    });
    expect(quote).toEqual(QUOTE);
  });

  it('returns the refusal the create would meet, as data', async () => {
    const refusal = { code: 'INSUFFICIENT_BALANCE', detail: 'Not enough USDC.' };
    const { kash } = setup(json({ data: { ...QUOTE, refusal }, _meta: META }));
    const quote = await kash.withdrawals.quote({
      amountAtomic: '5000000',
      network: 'solana',
      address: SOLANA_ADDRESS,
    });
    expect(quote.refusal).toEqual(refusal);
  });

  it.each([['0'], ['2.5'], ['-1'], ['01'], ['1e6']])(
    'refuses amountAtomic %s before sending',
    async (amountAtomic) => {
      const { kash, calls } = setup();
      await expect(
        kash.withdrawals.quote({ amountAtomic, network: 'solana', address: SOLANA_ADDRESS })
      ).rejects.toBeInstanceOf(KashValidationError);
      expect(calls).toHaveLength(0);
    }
  );
});

describe('withdrawals.create', () => {
  const body = {
    amountAtomic: '5000000',
    destination: { network: 'solana', address: SOLANA_ADDRESS },
  };

  it('POSTs the body with a generated Idempotency-Key and returns it with the withdrawal', async () => {
    const { kash, calls } = setup(
      json({ data: PENDING, _meta: { ...META, idempotent: false } }, 202)
    );
    const result = await kash.withdrawals.create(body);
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.url.pathname).toBe('/v1/withdrawals');
    expect(calls[0]!.body).toEqual(body);
    const sent = calls[0]!.headers.get('idempotency-key');
    expect(sent).toMatch(/^[A-Za-z0-9_\-:.]+$/);
    expect(result).toEqual({
      withdrawal: PENDING,
      outcome: 'created',
      idempotentReplay: false,
      idempotencyKey: sent,
    });
  });

  it('sends the same generated key on every retry of one call, and a new key per call', async () => {
    const { kash, calls } = setup(
      problem(503, 'DEPENDENCY_UNAVAILABLE'),
      json({ data: PENDING, _meta: { ...META, idempotent: true } }),
      json({ data: PENDING, _meta: { ...META, idempotent: false } }, 202)
    );
    const first = await kash.withdrawals.create(body);
    const second = await kash.withdrawals.create(body);
    const keys = calls.map((call) => call.headers.get('idempotency-key'));
    expect(keys[0]).toBe(keys[1]);
    expect(keys[0]).toBe(first.idempotencyKey);
    expect(first.outcome).toBe('existing');
    expect(second.idempotencyKey).toBe(keys[2]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("sends the caller's key unchanged", async () => {
    const { kash, calls } = setup(
      json({ data: PENDING, _meta: { ...META, idempotent: false } }, 202)
    );
    const result = await kash.withdrawals.create(body, { idempotencyKey: 'withdraw-42' });
    expect(calls[0]!.headers.get('idempotency-key')).toBe('withdraw-42');
    expect(result.idempotencyKey).toBe('withdraw-42');
  });

  it('refuses a malformed destination, an extra field or a bad key before sending', async () => {
    const { kash, calls } = setup();
    await expect(
      kash.withdrawals.create({ ...body, destination: { network: 'solana', address: '' } })
    ).rejects.toBeInstanceOf(KashValidationError);
    await expect(
      kash.withdrawals.create({ ...body, extra: 1 } as unknown as typeof body)
    ).rejects.toBeInstanceOf(KashValidationError);
    await expect(
      kash.withdrawals.create(body, { idempotencyKey: 'has space' })
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_FORMAT_INVALID' });
    expect(calls).toHaveLength(0);
  });

  it.each([
    [409, 'INSUFFICIENT_BALANCE', KashConflictError],
    [409, 'DAILY_LIMIT_EXCEEDED', KashConflictError],
    [409, 'WITHDRAWAL_WALLET_UNAVAILABLE', KashConflictError],
    [403, 'WITHDRAWAL_EARLY_ACCESS_REQUIRED', KashAuthorizationError],
    [403, 'INSUFFICIENT_SCOPE', KashAuthorizationError],
    [422, 'RECIPIENT_NOT_ALLOWED', KashValidationError],
    [400, 'WITHDRAWAL_BELOW_MINIMUM', KashValidationError],
  ] as const)('a %i %s refusal is thrown as its class', async (status, code, errorClass) => {
    const { kash, calls } = setup(problem(status, code));
    const error = await kash.withdrawals.create(body).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(errorClass);
    expect(error).toMatchObject({ code });
    expect(calls).toHaveLength(1);
  });
});

describe('withdrawals.list and get', () => {
  it('lists both channels, passes status and limit, and iterates every page', async () => {
    const { kash, calls } = setup(
      json({
        data: [PENDING, APP_WITHDRAWAL],
        pagination: { cursor: 'c2', hasMore: true, limit: 2 },
        _meta: META,
      }),
      json({
        data: [COMPLETED],
        pagination: { cursor: null, hasMore: false, limit: 2 },
        _meta: META,
      })
    );
    const page = await kash.withdrawals.list({ limit: 2, status: 'completed' });
    expect(Object.fromEntries(calls[0]!.url.searchParams)).toEqual({
      limit: '2',
      status: 'completed',
    });
    expect(page.data.map((w) => w.channel)).toEqual(['user_api', 'app']);
    const all: string[] = [];
    for await (const withdrawal of page) all.push(withdrawal.withdrawalId);
    expect(all).toHaveLength(3);
    expect(calls[1]!.url.searchParams.get('cursor')).toBe('c2');
  });

  it('gets one withdrawal by id', async () => {
    const { kash, calls } = setup(json({ data: COMPLETED, _meta: META }));
    expect(await kash.withdrawals.get(WITHDRAWAL_ID)).toEqual(COMPLETED);
    expect(calls[0]!.url.pathname).toBe(`/v1/withdrawals/${WITHDRAWAL_ID}`);
  });

  it('refuses a malformed id before sending', async () => {
    const { kash, calls } = setup();
    await expect(kash.withdrawals.get('../balance')).rejects.toBeInstanceOf(KashValidationError);
    expect(calls).toHaveLength(0);
  });
});

describe('withdrawals.waitFor', () => {
  it('polls with a doubling pause up to 30 s until a final status', async () => {
    vi.useFakeTimers();
    const bodies = [PENDING, PENDING, PENDING, PENDING, PENDING, PENDING, COMPLETED];
    const { kash, calls } = setup(...bodies.map((w) => json({ data: w, _meta: META })));
    const statuses: string[] = [];
    const done = kash.withdrawals.waitFor(WITHDRAWAL_ID, {
      onStatus: (w) => statuses.push(w.status),
    });
    // Pauses: 2, 4, 8, 16, 30, 30 s.
    const pauses = [2_000, 4_000, 8_000, 16_000, 30_000, 30_000];
    await vi.advanceTimersByTimeAsync(0);
    for (const [i, pause] of pauses.entries()) {
      expect(calls).toHaveLength(i + 1);
      await vi.advanceTimersByTimeAsync(pause - 1);
      expect(calls).toHaveLength(i + 1);
      await vi.advanceTimersByTimeAsync(1);
    }
    expect((await done).status).toBe('completed');
    expect(calls).toHaveLength(7);
    expect(statuses.at(-1)).toBe('completed');
  });

  it.each([['failed'], ['cancelled']])('returns a %s withdrawal as final', async (status) => {
    const { kash } = setup(json({ data: { ...PENDING, status }, _meta: META }));
    expect((await kash.withdrawals.waitFor(WITHDRAWAL_ID)).status).toBe(status);
  });

  it('keeps waiting through a status this SDK does not know, and times out', async () => {
    vi.useFakeTimers();
    const unknown = { ...PENDING, status: 'settling' };
    const { kash } = setup(
      ...Array.from({ length: 10 }, () => json({ data: unknown, _meta: META }))
    );
    const done = kash.withdrawals
      .waitFor(WITHDRAWAL_ID, { timeoutMs: 10_000 })
      .catch((err: unknown) => err);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await done).toBeInstanceOf(KashTimeoutError);
  });

  it('refuses a pause that would spin the loop', async () => {
    const { kash, calls } = setup();
    await expect(
      kash.withdrawals.waitFor(WITHDRAWAL_ID, { pollIntervalMs: 0 })
    ).rejects.toBeInstanceOf(KashValidationError);
    expect(calls).toHaveLength(0);
  });
});

describe('WithdrawalResourceSchema', () => {
  it('refuses an app withdrawal that names a key, and a key withdrawal with an empty prefix', () => {
    expect(
      WithdrawalResourceSchema.safeParse({ ...APP_WITHDRAWAL, apiKeyPrefix: 'kash_x' }).success
    ).toBe(false);
    expect(WithdrawalResourceSchema.safeParse({ ...PENDING, apiKeyPrefix: '' }).success).toBe(
      false
    );
    expect(WithdrawalResourceSchema.safeParse(PENDING).success).toBe(true);
  });

  it('F15 reads a key withdrawal whose key has since been deleted, with a null prefix', () => {
    const parsed = WithdrawalResourceSchema.safeParse({ ...PENDING, apiKeyPrefix: null });
    expect(parsed.success).toBe(true);
    expect(parsed.data).toMatchObject({ channel: 'user_api', apiKeyPrefix: null });
    // A prefix that is present is never empty.
    expect(WithdrawalResourceSchema.safeParse({ ...PENDING, apiKeyPrefix: '' }).success).toBe(
      false
    );
  });
});

describe('the withdrawal statuses (F11): one definition for every channel', () => {
  it('is the partner channel schema, not a copy', () => {
    expect(WithdrawalStatusSchema).toBe(PartnerWithdrawalStatusSchema);
  });

  it('ends a withdrawal on exactly the statuses the schema knows as final', () => {
    expect([...FINAL_WITHDRAWAL_STATUSES].sort()).toEqual(['cancelled', 'completed', 'failed']);
    for (const status of FINAL_WITHDRAWAL_STATUSES) {
      expect(WithdrawalStatusSchema.parse(status)).toBe(status);
    }
  });
});
