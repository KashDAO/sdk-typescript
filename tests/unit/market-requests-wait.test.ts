/**
 * `marketRequests.waitForStatus` (SDK-02): the default stop set, a caller's
 * predicate, an unknown status treated as in progress, the account on every
 * poll, timing refusals, timeout and abort. The clock is faked, so no test
 * waits in real time.
 *
 * Mutations: add `approved` to `DEFAULT_WAIT_STATUSES`
 * (`src/clients/market-requests.ts`) -> "SDK-02: the default wait does not
 * stop on %s" (approved); default `timeoutMs` 600_000 to 300_000 -> "SDK-02:
 * the default budget is 600 s at a 10 s interval".
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KashAbortedError, KashTimeoutError, KashValidationError } from '../../src/errors.js';
import { KashClient } from '../../src/index.js';
import { FIXTURE_MARKET_REQUEST } from '../contract/wire-shape.test.js';

import { META } from './_test-utils.js';

const ID = FIXTURE_MARKET_REQUEST.id;
const ACCOUNT = '3f2b8c1e-5d4a-4f6b-9c8d-7e6f5a4b3c2d';

type Call = { readonly url: string; readonly init: RequestInit };

/** A client whose GETs answer `statuses` in turn, repeating the last. */
function client(statuses: readonly string[]): { kash: KashClient; calls: Call[] } {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const status = statuses[Math.min(calls.length - 1, statuses.length - 1)];
    const request = { ...FIXTURE_MARKET_REQUEST, status };
    return new Response(JSON.stringify({ marketRequest: request, data: request, _meta: META }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  const kash = new KashClient({
    apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    baseUrl: 'https://api.test.local/v1',
    fetch: fetchImpl as unknown as typeof fetch,
    maxRetries: 0,
    conditionalRequests: false,
  });
  return { kash, calls };
}

type Settlement =
  | { readonly rejected: true; readonly reason: unknown }
  | { readonly rejected: false };

/**
 * How `promise` settles, with its handler attached at once: a wait that
 * rejects while the fake clock advances is never an unhandled rejection, and
 * the test awaits the outcome directly once the clock has moved.
 */
function settlement(promise: Promise<unknown>): Promise<Settlement> {
  return promise.then(
    (): Settlement => ({ rejected: false }),
    (reason: unknown): Settlement => ({ rejected: true, reason })
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('marketRequests.waitForStatus', () => {
  it.each(['live', 'failed', 'rejected', 'withdrawn', 'changes_requested'])(
    'SDK-02: the default wait stops on %s',
    async (final) => {
      const { kash, calls } = client(['submitted', 'approved', 'dispatching', final]);

      const wait = kash.marketRequests.waitForStatus(ID, { pollIntervalMs: 1_000 });
      await vi.advanceTimersByTimeAsync(3_000);

      await expect(wait).resolves.toMatchObject({ id: ID, status: final });
      expect(calls).toHaveLength(4);
    }
  );

  it.each(['draft', 'submitted', 'approved', 'dispatching', 'a_status_added_later'])(
    'SDK-02: the default wait does not stop on %s',
    async (passing) => {
      const { kash, calls } = client([passing, 'live']);

      const wait = kash.marketRequests.waitForStatus(ID, { pollIntervalMs: 1_000 });
      await vi.advanceTimersByTimeAsync(1_000);

      await expect(wait).resolves.toMatchObject({ status: 'live' });
      expect(calls).toHaveLength(2);
    }
  );

  it("SDK-02: stops on the caller's predicate, reports each read, and sends the account each poll", async () => {
    const { kash, calls } = client(['submitted', 'approved', 'live']);
    const seen: string[] = [];

    const wait = kash.marketRequests.waitForStatus(ID.toUpperCase(), {
      until: (status) => status === 'approved',
      onStatus: (r) => seen.push(r.status),
      pollIntervalMs: 1_000,
      account: ACCOUNT,
    });
    await vi.advanceTimersByTimeAsync(1_000);

    await expect(wait).resolves.toMatchObject({ status: 'approved' });
    expect(seen).toEqual(['submitted', 'approved']);
    expect(calls.map((c) => c.url)).toEqual([
      `https://api.test.local/v1/market-requests/${ID}`,
      `https://api.test.local/v1/market-requests/${ID}`,
    ]);
    for (const call of calls) {
      expect((call.init.headers as Record<string, string>)['Kash-Account']).toBe(ACCOUNT);
    }
  });

  it('SDK-02: times out with KashTimeoutError when the status never settles', async () => {
    const { kash } = client(['submitted']);

    const wait = kash.marketRequests.waitForStatus(ID, { timeoutMs: 5_000, pollIntervalMs: 1_000 });
    const settled = settlement(wait);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(await settled).toEqual({ rejected: true, reason: expect.any(KashTimeoutError) });
  });

  it('SDK-02: the default budget is 600 s at a 10 s interval', async () => {
    const { kash, calls } = client(['submitted']);

    const wait = kash.marketRequests.waitForStatus(ID);
    const settled = settlement(wait);
    await vi.advanceTimersByTimeAsync(599_000);
    expect(calls).toHaveLength(60);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await settled).toEqual({ rejected: true, reason: expect.any(KashTimeoutError) });
    expect(calls).toHaveLength(61);
  });

  it('SDK-02: aborts with KashAbortedError, waking from the sleep', async () => {
    const { kash, calls } = client(['submitted']);
    const controller = new AbortController();

    const wait = kash.marketRequests.waitForStatus(ID, {
      pollIntervalMs: 60_000,
      signal: controller.signal,
    });
    const settled = settlement(wait);
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    await vi.advanceTimersByTimeAsync(10);
    expect(await settled).toEqual({ rejected: true, reason: expect.any(KashAbortedError) });
    expect(calls).toHaveLength(1);
  });

  it.each([
    ['an interval under 1 s', { pollIntervalMs: 999 }],
    ['a NaN interval', { pollIntervalMs: Number.NaN }],
    ['a negative timeout', { timeoutMs: -1 }],
    ['an infinite timeout', { timeoutMs: Number.POSITIVE_INFINITY }],
  ])('SDK-02: refuses %s before any request', async (_label, timing) => {
    const { kash, calls } = client(['live']);

    await expect(kash.marketRequests.waitForStatus(ID, timing)).rejects.toBeInstanceOf(
      KashValidationError
    );
    expect(calls).toHaveLength(0);
  });

  it('SDK-02: refuses an id that is not a UUID before any request', async () => {
    const { kash, calls } = client(['live']);

    await expect(kash.marketRequests.waitForStatus('../x')).rejects.toBeInstanceOf(
      KashValidationError
    );
    expect(calls).toHaveLength(0);
  });
});
