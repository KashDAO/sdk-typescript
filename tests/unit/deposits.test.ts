/**
 * `kash.deposits` (AM-51, SDK): list, get and `waitFor`, against a stubbed
 * `fetch`. `waitFor` reads the balance no faster than every 30 s and reads the
 * history again only when Kash has read the chain since the last round.
 * Waits run on fake timers.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { KashTimeoutError, KashValidationError } from '../../src/errors.js';
import { KashClient } from '../../src/index.js';
import { DEPOSIT_READ_WINDOW_MS } from '../../src/money.js';

import { META } from './_test-utils.js';

const DEPOSIT_ID = '22222222-3333-4444-8555-666666666666';
const OTHER_ID = '33333333-4444-4555-8666-777777777777';

function deposit(depositId: string, amountAtomic: string): Record<string, unknown> {
  return {
    depositId,
    chain: 'solana',
    signature: '5h1QxQ5vN3w3pDrCYCMWgxqbRKZCMsPzVTJgUuEDmnA8',
    senderAddress: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin',
    asset: 'USDC',
    amountAtomic,
    blockTime: '2026-12-20T10:00:00.000Z',
    detectedAt: '2026-12-20T10:00:20.000Z',
  };
}

const BALANCE = {
  usdcAtomic: '0',
  pendingWithdrawalsAtomic: '0',
  availableAtomic: '0',
  observedAt: '2026-12-20T10:00:00.000Z',
};

type Call = { url: URL };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function list(data: unknown[], checkedAt: string | null, cursor: string | null = null): Response {
  return json({
    data,
    pagination: { cursor, hasMore: cursor !== null, limit: 50 },
    _meta: { ...META, depositsCheckedAt: checkedAt },
  });
}

function balance(checkedAt: string | null | undefined): Response {
  const data = checkedAt === undefined ? BALANCE : { ...BALANCE, depositsCheckedAt: checkedAt };
  return json({ balance: data, _meta: META });
}

/** Routes each request to the next queued answer for its path. */
function setup(routes: Record<'balance' | 'deposits', Response[]>): {
  kash: KashClient;
  calls: Call[];
} {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    calls.push({ url });
    const queue = url.pathname.endsWith('/balance') ? routes.balance : routes.deposits;
    const next = queue.shift();
    if (!next) throw new Error(`no response queued for ${url.pathname}`);
    return next;
  });
  const kash = new KashClient({
    apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    baseUrl: 'https://api.test.local/v1',
    fetch: fetchImpl as typeof fetch,
    maxRetries: 0,
    conditionalRequests: false,
  });
  return { kash, calls };
}

function paths(calls: Call[]): string[] {
  return calls.map((call) => call.url.pathname.replace('/v1/', ''));
}

afterEach(() => {
  vi.useRealTimers();
});

describe('deposits.list and get', () => {
  it('GETs /deposits with cursor, limit and since, and iterates every page', async () => {
    const { kash, calls } = setup({
      balance: [],
      deposits: [
        list([deposit(DEPOSIT_ID, '5000000')], '2026-12-20T10:00:30.000Z', 'c2'),
        list([deposit(OTHER_ID, '1000000')], '2026-12-20T10:00:30.000Z'),
      ],
    });
    const page = await kash.deposits.list({ limit: 1, since: '2026-12-20T00:00:00.000Z' });
    expect(Object.fromEntries(calls[0]!.url.searchParams)).toEqual({
      limit: '1',
      since: '2026-12-20T00:00:00.000Z',
    });
    const ids: string[] = [];
    for await (const d of page) ids.push(d.depositId);
    expect(ids).toEqual([DEPOSIT_ID, OTHER_ID]);
    expect(calls[1]!.url.searchParams.get('cursor')).toBe('c2');
  });

  it('sends since in UTC, the only form the API takes, and refuses one that is not an instant', async () => {
    const { kash, calls } = setup({ balance: [], deposits: [list([], null)] });
    await kash.deposits.list({ since: '2026-12-20T11:30:00+01:30' });
    expect(calls[0]!.url.searchParams.get('since')).toBe('2026-12-20T10:00:00.000Z');
    await expect(kash.deposits.list({ since: 'yesterday' })).rejects.toBeInstanceOf(
      KashValidationError
    );
    expect(calls).toHaveLength(1);
  });

  it('refuses a page larger than the API serves before sending', async () => {
    const { kash, calls } = setup({ balance: [], deposits: [] });
    await expect(kash.deposits.list({ limit: 51 })).rejects.toBeInstanceOf(KashValidationError);
    expect(calls).toHaveLength(0);
  });

  it('gets one deposit, and refuses a malformed id before sending', async () => {
    const { kash, calls } = setup({
      balance: [],
      deposits: [json({ data: deposit(DEPOSIT_ID, '5000000'), _meta: META })],
    });
    expect((await kash.deposits.get(DEPOSIT_ID)).amountAtomic).toBe('5000000');
    expect(calls[0]!.url.pathname).toBe(`/v1/deposits/${DEPOSIT_ID}`);
    await expect(kash.deposits.get('x/../y')).rejects.toBeInstanceOf(KashValidationError);
    expect(calls).toHaveLength(1);
  });
});

describe('deposits.waitFor', () => {
  const SINCE = '2026-12-20T09:59:00.000Z';

  it('reads the balance every 30 s, and the history only when Kash read the chain since', async () => {
    vi.useFakeTimers();
    const { kash, calls } = setup({
      balance: [
        balance(null),
        balance('2026-12-20T10:00:00.000Z'),
        balance('2026-12-20T10:00:00.000Z'),
        balance('2026-12-20T10:00:31.000Z'),
      ],
      deposits: [
        list([], null),
        list([], '2026-12-20T10:00:00.000Z'),
        list(
          [deposit(DEPOSIT_ID, '4000000'), deposit(OTHER_ID, '6000000')],
          '2026-12-20T10:00:31.000Z'
        ),
      ],
    });
    const seen: unknown[] = [];
    const done = kash.deposits.waitFor({
      minAmountAtomic: '10000000',
      since: SINCE,
      onBalance: (b) => seen.push(b.depositsCheckedAt),
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(paths(calls)).toEqual(['balance', 'deposits']);
    await vi.advanceTimersByTimeAsync(DEPOSIT_READ_WINDOW_MS - 1);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    // depositsCheckedAt moved: read the history again.
    expect(paths(calls)).toEqual(['balance', 'deposits', 'balance', 'deposits']);
    await vi.advanceTimersByTimeAsync(DEPOSIT_READ_WINDOW_MS);
    // Unchanged: the history is not read again.
    expect(paths(calls).slice(4)).toEqual(['balance']);
    await vi.advanceTimersByTimeAsync(DEPOSIT_READ_WINDOW_MS);
    const result = await done;
    expect(result.totalAtomic).toBe('10000000');
    expect(result.deposits.map((d) => d.depositId)).toEqual([DEPOSIT_ID, OTHER_ID]);
    expect(paths(calls).slice(5)).toEqual(['balance', 'deposits']);
    for (const call of calls.filter((c) => c.url.pathname.endsWith('/deposits'))) {
      expect(call.url.searchParams.get('since')).toBe(SINCE);
      expect(call.url.searchParams.get('limit')).toBe('50');
    }
    expect(seen).toHaveLength(4);
  });

  it('reads the history every round when the balance carries no depositsCheckedAt', async () => {
    vi.useFakeTimers();
    const { kash, calls } = setup({
      balance: [balance(undefined), balance(undefined)],
      deposits: [list([], null), list([deposit(DEPOSIT_ID, '1')], null)],
    });
    const done = kash.deposits.waitFor({ minAmountAtomic: '1', since: SINCE });
    await vi.advanceTimersByTimeAsync(DEPOSIT_READ_WINDOW_MS);
    expect((await done).totalAtomic).toBe('1');
    expect(paths(calls)).toEqual(['balance', 'deposits', 'balance', 'deposits']);
  });

  it('sums every page of deposits exactly, beyond the float range', async () => {
    // A full page of 50 (the size waitFor asks for), then a short last page.
    const big = '9007199254740993';
    const fullPage = Array.from({ length: 50 }, (_, i) =>
      deposit(`22222222-3333-4444-8555-${String(i).padStart(12, '0')}`, big)
    );
    const { kash, calls } = setup({
      balance: [balance('2026-12-20T10:00:00.000Z')],
      deposits: [
        list(fullPage, '2026-12-20T10:00:00.000Z', 'c2'),
        list([deposit(OTHER_ID, big)], '2026-12-20T10:00:00.000Z'),
      ],
    });
    const expected = (BigInt(big) * 51n).toString();
    const result = await kash.deposits.waitFor({ minAmountAtomic: expected, since: SINCE });
    expect(result.totalAtomic).toBe(expected);
    expect(result.deposits).toHaveLength(51);
    expect(calls[2]!.url.searchParams.get('cursor')).toBe('c2');
  });

  it('sends since in UTC, and defaults it to when the call starts', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T10:00:00.000Z'));
    const { kash, calls } = setup({
      balance: [balance('2026-12-20T10:00:00.000Z'), balance('2026-12-20T10:00:00.000Z')],
      deposits: [
        list([deposit(DEPOSIT_ID, '1')], '2026-12-20T10:00:00.000Z'),
        list([deposit(DEPOSIT_ID, '1')], '2026-12-20T10:00:00.000Z'),
      ],
    });
    await kash.deposits.waitFor({ minAmountAtomic: '1', since: '2026-12-20T11:00:00+01:00' });
    expect(calls[1]!.url.searchParams.get('since')).toBe('2026-12-20T10:00:00.000Z');
    await kash.deposits.waitFor({ minAmountAtomic: '1' });
    expect(calls[3]!.url.searchParams.get('since')).toBe('2026-12-20T10:00:00.000Z');
  });

  it('times out when the deposits never reach the minimum', async () => {
    vi.useFakeTimers();
    const { kash } = setup({
      balance: Array.from({ length: 5 }, () => balance('2026-12-20T10:00:00.000Z')),
      deposits: [list([deposit(DEPOSIT_ID, '1')], '2026-12-20T10:00:00.000Z')],
    });
    const done = kash.deposits
      .waitFor({ minAmountAtomic: '2', since: SINCE, timeoutMs: 90_000 })
      .catch((err: unknown) => err);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(await done).toBeInstanceOf(KashTimeoutError);
  });

  it.each([
    [{ minAmountAtomic: '0' }],
    [{ minAmountAtomic: '1.5' }],
    [{ minAmountAtomic: '-1' }],
    [{ minAmountAtomic: '1', since: 'yesterday' }],
    [{ minAmountAtomic: '1', pollIntervalMs: DEPOSIT_READ_WINDOW_MS - 1 }],
  ])('refuses %o before sending', async (opts) => {
    const { kash, calls } = setup({ balance: [], deposits: [] });
    await expect(kash.deposits.waitFor(opts)).rejects.toBeInstanceOf(KashValidationError);
    expect(calls).toHaveLength(0);
  });
});
