import { describe, expect, it, vi } from 'vitest';

import { KashClient, KashValidationError } from '../../src/index.js';

import { META } from './_test-utils.js';

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

const USAGE = {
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

describe('AccountClient', () => {
  it('usage — calls GET /account/usage and unwraps the data envelope', async () => {
    const fetchSpy = vi.fn(async () => jsonResponse({ data: USAGE, _meta: META }));
    const kash = new KashClient({
      apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
      baseUrl: 'https://api.test.local/v1',
      fetch: fetchSpy as typeof fetch,
      maxRetries: 0,
    });
    const result = await kash.account.usage();
    expect(result).toEqual(USAGE);

    const url = fetchSpy.mock.calls[0]![0] as string;
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    expect(url).toContain('/v1/account/usage');
    expect(init.method).toBe('GET');
  });

  it('usage — surfaces successRate: null when total === 0 (no division by zero)', async () => {
    const empty = {
      ...USAGE,
      trades: {
        '24h': {
          total: 0,
          completed: 0,
          failed: 0,
          successRate: null,
          latencyMs: { p50: null, p99: null },
        },
        '7d': { total: 0, completed: 0, failed: 0, successRate: null },
        '30d': { total: 0, completed: 0, failed: 0, successRate: null },
      },
    };
    const fetchSpy = vi.fn(async () => jsonResponse({ data: empty, _meta: META }));
    const kash = new KashClient({
      apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
      fetch: fetchSpy as typeof fetch,
      maxRetries: 0,
    });
    const result = await kash.account.usage();
    expect(result.trades['24h'].successRate).toBeNull();
    expect(result.trades['24h'].latencyMs.p99).toBeNull();
  });
});

const ACCOUNT_KEY_ID = '7e6d5c4b-3a29-4817-a6f5-e4d3c2b1a098';

const ACCOUNT = {
  id: '3f2b8c1e-4a5d-4e6f-9a7b-1c2d3e4f5a6b',
  createdAt: '2026-12-18T09:00:00.000Z',
  operatedBy: 'agent',
  depositAddress: 'KashAgentWa11et111111111111111111111111111',
  usdcTokenAccount: 'KashAgentUsdcAccount1111111111111111111111',
  registrationCountry: 'CA',
};

const ACCOUNT_KEY = {
  id: ACCOUNT_KEY_ID,
  name: 'trading agent',
  prefix: 'kash_test_Ab12Cd',
  scopes: ['markets:read', 'trades:write'],
  createdAt: '2026-12-18T09:01:00.000Z',
  lastUsedAt: null,
  expiresAt: null,
  revokedAt: null,
};

function accountClient(fetchSpy: ReturnType<typeof vi.fn>): KashClient {
  return new KashClient({
    apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    baseUrl: 'https://api.test.local/v1',
    fetch: fetchSpy as unknown as typeof fetch,
    maxRetries: 0,
  });
}

describe('AccountClient self-service reads', () => {
  it('get returns the account with operatedBy agent and the deposit address (AS-63)', async () => {
    const fetchSpy = vi.fn(async () => jsonResponse({ data: ACCOUNT, _meta: META }));
    const account = await accountClient(fetchSpy).account.get();
    expect(account).toEqual(ACCOUNT);
    expect(account.operatedBy).toBe('agent');
    expect(account.depositAddress).toBe(ACCOUNT.depositAddress);
    const url = new URL(fetchSpy.mock.calls[0]![0] as string);
    expect(url.pathname).toBe('/v1/account');
    expect((fetchSpy.mock.calls[0]![1] as RequestInit).method).toBe('GET');
  });

  it('get accepts an account whose wallet is not provisioned yet', async () => {
    const pending = { ...ACCOUNT, depositAddress: null, usdcTokenAccount: null };
    const fetchSpy = vi.fn(async () => jsonResponse({ data: pending, _meta: META }));
    const account = await accountClient(fetchSpy).account.get();
    expect(account.depositAddress).toBeNull();
  });

  it('keys pages with cursor and limit 50 by default, and refuses limit 0 and 101 before sending', async () => {
    const fetchSpy = vi.fn(async (url: string) => {
      const cursor = new URL(url).searchParams.get('cursor');
      return jsonResponse({
        data: cursor === null ? [ACCOUNT_KEY] : [{ ...ACCOUNT_KEY, id: ACCOUNT.id }],
        pagination:
          cursor === null
            ? { cursor: 'c-2', hasMore: true, limit: 50 }
            : { cursor: null, hasMore: false, limit: 50 },
        _meta: META,
      });
    });
    const kash = accountClient(fetchSpy);
    const page = await kash.account.keys();
    expect(page.data).toEqual([ACCOUNT_KEY]);
    expect(page.nextCursor).toBe('c-2');
    const first = new URL(fetchSpy.mock.calls[0]![0] as string);
    expect(first.pathname).toBe('/v1/account/keys');
    expect(first.searchParams.get('limit')).toBe('50');
    expect(first.searchParams.has('cursor')).toBe(false);

    const next = await page.getNextPage();
    expect(next?.data[0]?.id).toBe(ACCOUNT.id);
    expect(new URL(fetchSpy.mock.calls[1]![0] as string).searchParams.get('cursor')).toBe('c-2');

    await kash.account.keys({ cursor: 'c-9', limit: 7 });
    const third = new URL(fetchSpy.mock.calls[2]![0] as string);
    expect(third.searchParams.get('cursor')).toBe('c-9');
    expect(third.searchParams.get('limit')).toBe('7');

    fetchSpy.mockClear();
    await expect(kash.account.keys({ limit: 0 })).rejects.toBeInstanceOf(KashValidationError);
    await expect(kash.account.keys({ limit: 101 })).rejects.toBeInstanceOf(KashValidationError);
    await expect(kash.account.securityEvents({ limit: 101 })).rejects.toBeInstanceOf(
      KashValidationError
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('securityEvents lists a recovered event and an unknown action without failing', async () => {
    const events = [
      {
        id: '11111111-2222-4333-8444-555555555555',
        action: 'recovered',
        occurredAt: '2026-12-18T09:05:00.000Z',
        keyId: ACCOUNT_KEY_ID,
        keyPrefix: 'kash_test_Ab12Cd',
        source: 'public_api',
      },
      {
        id: '11111111-2222-4333-8444-666666666666',
        action: 'key_frozen_by_a_future_api',
        occurredAt: '2026-12-18T09:06:00.000Z',
        keyId: null,
        keyPrefix: null,
        source: null,
      },
    ];
    const fetchSpy = vi.fn(async () =>
      jsonResponse({
        data: events,
        pagination: { cursor: null, hasMore: false, limit: 50 },
        _meta: META,
      })
    );
    const page = await accountClient(fetchSpy).account.securityEvents();
    expect(page.data).toEqual(events);
    expect(page.data.map((event) => event.action)).toEqual([
      'recovered',
      'key_frozen_by_a_future_api',
    ]);
    const url = new URL(fetchSpy.mock.calls[0]![0] as string);
    expect(url.pathname).toBe('/v1/account/security-events');
    expect(url.searchParams.get('limit')).toBe('50');
  });
});
