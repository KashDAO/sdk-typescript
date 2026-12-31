/**
 * `kash.accounts`: agent sign-up and the account-secret key routes
 * (AS-54 to AS-62). Every `fetch` is stubbed; waits run on fake timers.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  KashAbortedError,
  KashAuthorizationError,
  KashClient,
  KashConfigurationError,
  KashConflictError,
  KashNotFoundError,
  KashTimeoutError,
  KashValidationError,
  PRODUCTION_BASE_URL,
  STAGING_BASE_URL,
  type KashClientConfigInput,
} from '../../src/index.js';
import { ACCOUNT_KEY_MAX_SCOPES } from '../../src/account-scopes.js';

const SIGNUP_ID = '3f2b8c1e-4a5d-4e6f-9a7b-1c2d3e4f5a6b';
const KEY_ID = '7e6d5c4b-3a29-4817-a6f5-e4d3c2b1a098';
/** 43 base64url characters, as `generateAccountSecret` makes them. */
const SECRET = 'Zq3_vT8-xW2yN5mK9pL4rB7cD1fG6hJ0sA3eU8iO2nQ';
const ISSUED_KEY = 'kash_test_Ab12Cd34Ef56Gh78Ij90Kl12Mn34Op56';
const CLIENT_KEY = 'kash_test_abcabcabcabcabcabcabcabcabcabcab';
const META = { requestId: 'req-1', timestamp: '2026-12-18T09:00:00.000Z' };

const ISSUED = {
  id: KEY_ID,
  key: ISSUED_KEY,
  prefix: 'kash_test_Ab12Cd',
  name: 'trading agent',
  scopes: [
    'markets:read',
    'markets:quote',
    'portfolio:read',
    'trades:read',
    'trades:write',
    'webhooks:manage',
  ],
  tier: 'free',
  createdAt: '2026-12-18T09:01:00.000Z',
};
const REPLAYED = {
  id: KEY_ID,
  prefix: 'kash_test_Ab12Cd',
  status: 'active',
  createdAt: '2026-12-18T09:01:00.000Z',
};

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function problem(
  status: number,
  code: string,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {}
): Response {
  return new Response(
    JSON.stringify({
      type: 'about:blank',
      title: code,
      status,
      code,
      detail: `${code} detail`,
      ...extra,
    }),
    { status, headers: { 'content-type': 'application/problem+json', ...headers } }
  );
}

const provisioning = (): Response =>
  problem(409, 'ACCOUNT_PROVISIONING', {}, { 'retry-after': '5' });
const issued = (): Response => json(201, { data: ISSUED, _meta: { ...META, idempotent: false } });

type FetchSpy = ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>;

function sequence(...responses: Array<Response | (() => Response) | Error>): FetchSpy {
  const queue = [...responses];
  return vi.fn(async () => {
    const next = queue.shift();
    if (next === undefined) throw new Error('unexpected extra request');
    if (next instanceof Error) throw next;
    return typeof next === 'function' ? next() : next;
  });
}

type HookLog = { readonly events: unknown[] };

function client(
  fetchSpy: FetchSpy,
  overrides: KashClientConfigInput = {},
  hooks?: HookLog
): KashClient {
  const record = (event: unknown): void => {
    hooks?.events.push(event);
  };
  return new KashClient({
    apiKey: CLIENT_KEY,
    baseUrl: 'https://api.test.local/v1',
    fetch: fetchSpy as unknown as typeof fetch,
    maxRetries: 0,
    retryBaseDelayMs: 1,
    retryMaxDelayMs: 1,
    hooks: { onRequest: record, onResponse: record, onRetry: record, onError: record },
    ...overrides,
  });
}

function sent(
  fetchSpy: FetchSpy,
  call = 0
): {
  readonly url: URL;
  readonly headers: Record<string, string>;
  readonly body: unknown;
  readonly rawBody: string | undefined;
} {
  const [url, init] = fetchSpy.mock.calls[call]!;
  const rawBody = init.body as string | undefined;
  return {
    url: new URL(url),
    headers: init.headers as Record<string, string>,
    body: rawBody === undefined ? undefined : JSON.parse(rawBody),
    rawBody,
  };
}

function hasApiKeyHeader(headers: Record<string, string>): boolean {
  return Object.keys(headers).some((name) => name.toLowerCase() === 'x-api-key');
}

async function caught(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error('expected a rejection');
}

/** Run a call to completion on fake timers, one second at a time. */
async function settle<T>(promise: Promise<T>): Promise<T> {
  let done = false;
  const tracked = promise.finally(() => {
    done = true;
  });
  tracked.catch(() => undefined);
  for (let i = 0; i < 600 && !done; i += 1) await vi.advanceTimersByTimeAsync(1_000);
  return tracked;
}

const keyBody = { accountSecret: SECRET, name: 'trading agent' } as const;

describe('accounts.signUp', () => {
  beforeEach(() => {
    vi.stubEnv('KASH_API_KEY', '');
    vi.stubEnv('KASH_BASE_URL', '');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('signUp sends termsVersion, the secret and name with no X-API-Key and returns the secret and key it used (AS-56, AS-57)', async () => {
    const fetchSpy = sequence(
      json(202, {
        data: { signupId: SIGNUP_ID, status: 'provisioning' },
        _meta: { ...META, idempotent: false },
      })
    );
    const result = await client(fetchSpy).accounts.signUp(
      { termsVersion: '2025-06-01', accountSecret: SECRET, name: 'my agent' },
      { idempotencyKey: 'signup-key-1' }
    );

    expect(result).toEqual({
      signupId: SIGNUP_ID,
      status: 'provisioning',
      accountSecret: SECRET,
      idempotencyKey: 'signup-key-1',
      idempotentReplay: false,
    });
    const request = sent(fetchSpy);
    expect(request.url.pathname).toBe('/v1/accounts');
    expect(request.body).toEqual({
      termsVersion: '2025-06-01',
      accountSecret: SECRET,
      name: 'my agent',
    });
    expect(hasApiKeyHeader(request.headers)).toBe(false);
    expect(request.headers['Idempotency-Key']).toBe('signup-key-1');
  });

  it('generates the secret and the Idempotency-Key when the caller gives neither, and returns the ones sent', async () => {
    const fetchSpy = sequence(
      json(202, {
        data: { signupId: SIGNUP_ID, status: 'provisioning' },
        _meta: { ...META, idempotent: true },
      })
    );
    const result = await client(fetchSpy).accounts.signUp({ termsVersion: '2025-06-01' });
    const request = sent(fetchSpy);
    expect(result.accountSecret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(request.body).toEqual({
      termsVersion: '2025-06-01',
      accountSecret: result.accountSecret,
    });
    expect(request.headers['Idempotency-Key']).toBe(result.idempotencyKey);
    expect(result.idempotencyKey.length).toBeGreaterThan(0);
    expect(result.idempotentReplay).toBe(true);
  });

  it('signUp refuses the default base URL without a key, sending nothing (AS-55)', async () => {
    const fetchSpy = sequence();
    const kash = new KashClient({ fetch: fetchSpy as unknown as typeof fetch });
    expect(kash.config.baseUrl).toBe(PRODUCTION_BASE_URL);

    const err = await caught(kash.accounts.signUp({ termsVersion: '2025-06-01' }));
    expect(err).toBeInstanceOf(KashConfigurationError);
    expect((err as KashConfigurationError).code).toBe('SDK_BASE_URL_REQUIRED');
    expect((err as Error).message).toContain(
      'Pass baseUrl (STAGING_BASE_URL or PRODUCTION_BASE_URL) or set KASH_BASE_URL'
    );

    // withConfig copies a baseUrl into the new config; the default stays a default.
    const copied = kash.withConfig({ timeoutMs: 5_000 });
    await expect(copied.accounts.signUp({ termsVersion: '2025-06-01' })).rejects.toMatchObject({
      code: 'SDK_BASE_URL_REQUIRED',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('an explicit baseUrl or KASH_BASE_URL passes (AS-55)', async () => {
    const accepted = (): Response =>
      json(202, {
        data: { signupId: SIGNUP_ID, status: 'provisioning' },
        _meta: { ...META, idempotent: false },
      });
    const body = { termsVersion: '2025-06-01', accountSecret: SECRET };

    const explicit = sequence(accepted);
    await new KashClient({
      baseUrl: STAGING_BASE_URL,
      fetch: explicit as unknown as typeof fetch,
    }).accounts.signUp(body);
    expect(sent(explicit).url.origin + '/v1').toBe(STAGING_BASE_URL);

    const viaWithConfig = sequence(accepted);
    await new KashClient({ fetch: viaWithConfig as unknown as typeof fetch })
      .withConfig({ baseUrl: STAGING_BASE_URL })
      .accounts.signUp(body);
    expect(viaWithConfig).toHaveBeenCalledOnce();

    vi.stubEnv('KASH_BASE_URL', 'https://api-staging.kash.bot/v1');
    const fromEnv = sequence(accepted);
    await new KashClient({ fetch: fromEnv as unknown as typeof fetch }).accounts.signUp(body);
    expect(sent(fromEnv).url.host).toBe('api-staging.kash.bot');
  });

  it('a transport retry of signUp repeats the same Idempotency-Key and body (AS-57)', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const fetchSpy = sequence(
      problem(503, 'DEPENDENCY_UNAVAILABLE'),
      new TypeError('fetch failed'),
      json(202, {
        data: { signupId: SIGNUP_ID, status: 'provisioning' },
        _meta: { ...META, idempotent: false },
      })
    );
    const result = await client(fetchSpy, { maxRetries: 3 }).accounts.signUp({
      termsVersion: '2025-06-01',
    });

    expect(fetchSpy).toHaveBeenCalledTimes(3);
    const attempts = [0, 1, 2].map((i) => sent(fetchSpy, i));
    expect(new Set(attempts.map((a) => a.headers['Idempotency-Key']))).toEqual(
      new Set([result.idempotencyKey])
    );
    expect(new Set(attempts.map((a) => a.rawBody)).size).toBe(1);
    expect(attempts[0]!.body).toMatchObject({ accountSecret: result.accountSecret });
  });

  it('a 422 TERMS_VERSION_MISMATCH is thrown with currentTermsVersion and never re-sent (AS-62)', async () => {
    const fetchSpy = sequence(
      problem(422, 'TERMS_VERSION_MISMATCH', { currentTermsVersion: '2025-06-01' })
    );
    const err = await caught(
      client(fetchSpy, { maxRetries: 3 }).accounts.signUp({
        termsVersion: '2024-01-01',
        accountSecret: SECRET,
      })
    );
    expect(err).toBeInstanceOf(KashValidationError);
    expect((err as KashValidationError).code).toBe('TERMS_VERSION_MISMATCH');
    expect((err as KashValidationError).extensions).toMatchObject({
      currentTermsVersion: '2025-06-01',
    });
    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(sent(fetchSpy).body).toMatchObject({ termsVersion: '2024-01-01' });
  });

  it('refuses a missing termsVersion and a name with a control character before sending', async () => {
    const fetchSpy = sequence();
    const kash = client(fetchSpy);
    await expect(kash.accounts.signUp({} as never)).rejects.toMatchObject({
      code: 'SDK_VALIDATION',
      issues: [{ path: 'termsVersion' }],
    });
    await expect(
      kash.accounts.signUp({ termsVersion: '2025-06-01', name: 'a\u0000b' })
    ).rejects.toMatchObject({
      code: 'SDK_VALIDATION',
      issues: [{ path: 'name' }],
    });
    await expect(
      kash.accounts.signUp({ termsVersion: '2025-06-01', name: 'x'.repeat(81) })
    ).rejects.toMatchObject({
      code: 'SDK_VALIDATION',
      issues: [{ path: 'name' }],
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('accounts.issueKey: the provisioning wait', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    vi.setSystemTime(new Date('2026-12-18T09:00:00.000Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('AS-79 the default floor is the account budget refill interval, 12 s, over a shorter Retry-After', async () => {
    const fetchSpy = sequence(provisioning, provisioning, issued);
    const waits: Array<{ delayMs: number }> = [];
    await settle(
      client(fetchSpy).accounts.issueKey(SIGNUP_ID, keyBody, {
        onWait: (event) => waits.push(event),
      })
    );
    expect(waits.map((w) => w.delayMs)).toEqual([12_000, 12_000]);
    // Five answers a minute at most: never faster than the budget refills.
    expect(60_000 / waits[0]!.delayMs).toBeLessThanOrEqual(5);
  });

  it('the wait ignores a wall-clock step: its elapsed time is monotonic', async () => {
    const fetchSpy = sequence(provisioning, provisioning, issued);
    const result = client(fetchSpy).accounts.issueKey(SIGNUP_ID, keyBody, {
      pollIntervalMs: 1_000,
      timeoutMs: 30_000,
      onWait: () => {
        // The wall clock jumps an hour ahead during the wait.
        vi.setSystemTime(Date.now() + 60 * 60 * 1000);
      },
    });
    await expect(settle(result)).resolves.toMatchObject({ kind: 'issued' });
  });

  it('waits while provisioning with one Idempotency-Key at Retry-After (AS-58)', async () => {
    const sentAt: number[] = [];
    const responses = [provisioning, provisioning, provisioning, issued];
    const fetchSpy: FetchSpy = vi.fn(async () => {
      sentAt.push(Date.now());
      return responses.shift()!();
    });
    const waits: unknown[] = [];

    const result = await settle(
      client(fetchSpy).accounts.issueKey(SIGNUP_ID, keyBody, {
        pollIntervalMs: 1_000,
        onWait: (event) => waits.push(event),
      })
    );

    expect(result.kind).toBe('issued');
    expect(result.kind === 'issued' && result.key.key).toBe(ISSUED_KEY);
    expect(fetchSpy).toHaveBeenCalledTimes(4);
    const keys = new Set([0, 1, 2, 3].map((i) => sent(fetchSpy, i).headers['Idempotency-Key']));
    expect(keys).toEqual(new Set([result.idempotencyKey]));
    for (let i = 1; i < sentAt.length; i += 1) {
      expect(sentAt[i]! - sentAt[i - 1]!).toBeGreaterThanOrEqual(5_000);
    }
    expect(waits).toEqual([
      { attempt: 1, reason: 'provisioning', delayMs: 5_000 },
      { attempt: 2, reason: 'provisioning', delayMs: 5_000 },
      { attempt: 3, reason: 'provisioning', delayMs: 5_000 },
    ]);
    const first = sent(fetchSpy);
    expect(first.url.pathname).toBe(`/v1/accounts/${SIGNUP_ID}/keys`);
    expect(first.body).toEqual({ accountSecret: SECRET, name: 'trading agent' });
    expect(hasApiKeyHeader(first.headers)).toBe(false);
  });

  it('the wait floor is pollIntervalMs when Retry-After is shorter', async () => {
    const fetchSpy = sequence(
      problem(409, 'ACCOUNT_PROVISIONING', {}, { 'retry-after': '1' }),
      problem(409, 'ACCOUNT_PROVISIONING'),
      issued
    );
    const waits: Array<{ delayMs: number }> = [];
    await settle(
      client(fetchSpy).accounts.issueKey(SIGNUP_ID, keyBody, {
        pollIntervalMs: 3_000,
        onWait: (event) => waits.push(event),
      })
    );
    expect(waits.map((w) => w.delayMs)).toEqual([3_000, 3_000]);
  });

  it('a 429 during the wait is waited out (AS-59)', async () => {
    const fetchSpy = sequence(
      provisioning,
      problem(429, 'RATE_LIMIT_EXCEEDED', {}, { 'retry-after': '12' }),
      problem(429, 'RATE_LIMIT_EXCEEDED'),
      issued
    );
    const waits: unknown[] = [];
    const result = await settle(
      client(fetchSpy).accounts.issueKey(SIGNUP_ID, keyBody, {
        pollIntervalMs: 2_000,
        onWait: (event) => waits.push(event),
      })
    );
    expect(result.kind).toBe('issued');
    expect(waits).toEqual([
      { attempt: 1, reason: 'provisioning', delayMs: 5_000 },
      { attempt: 2, reason: 'rate_limited', delayMs: 12_000 },
      { attempt: 3, reason: 'rate_limited', delayMs: 2_000 },
    ]);
    expect(
      new Set([0, 1, 2, 3].map((i) => sent(fetchSpy, i).headers['Idempotency-Key'])).size
    ).toBe(1);
  });

  // RED before 2026-12-22: it asked again at once, thousands of times.
  it('a Retry-After of 0 still waits a second', async () => {
    const fetchSpy = sequence(
      problem(429, 'RATE_LIMIT_EXCEEDED', {}, { 'retry-after': '0' }),
      issued
    );
    const waits: unknown[] = [];
    await settle(
      client(fetchSpy).accounts.issueKey(SIGNUP_ID, keyBody, {
        onWait: (event) => waits.push(event),
      })
    );
    expect(waits).toEqual([{ attempt: 1, reason: 'rate_limited', delayMs: 1_000 }]);
  });

  it.each([
    ['ACCOUNT_PROVISIONING_FAILED', 409, KashConflictError],
    ['ACCOUNT_SIGNUP_NOT_FOUND', 404, KashNotFoundError],
    ['ACCOUNT_API_SUSPENDED', 403, KashAuthorizationError],
  ] as const)(
    'ACCOUNT_PROVISIONING_FAILED, ACCOUNT_SIGNUP_NOT_FOUND and ACCOUNT_API_SUSPENDED end the wait at once: %s (AS-58)',
    async (code, status, errorClass) => {
      const fetchSpy = sequence(provisioning, problem(status, code, {}, { 'retry-after': '5' }));
      const err = await settle(client(fetchSpy).accounts.issueKey(SIGNUP_ID, keyBody)).catch(
        (e: unknown) => e
      );
      expect(err).toBeInstanceOf(errorClass);
      expect((err as KashConflictError).code).toBe(code);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    }
  );

  it('times out with SDK_POLL_TIMEOUT and aborts with KashAbortedError (AS-58)', async () => {
    const always: FetchSpy = vi.fn(async () => provisioning());
    const err = await settle(
      client(always).accounts.issueKey(SIGNUP_ID, keyBody, {
        timeoutMs: 30_000,
        idempotencyKey: 'issue-1',
      })
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(KashTimeoutError);
    expect((err as KashTimeoutError).code).toBe('SDK_POLL_TIMEOUT');
    expect((err as Error).message).toContain('same idempotencyKey');
    // Sent at 0 s, 12 s and 24 s; a further 12 s wait would pass 30 s.
    expect(always).toHaveBeenCalledTimes(3);

    const controller = new AbortController();
    const aborting: FetchSpy = vi.fn(async () => provisioning());
    const pending = client(aborting).accounts.issueKey(SIGNUP_ID, keyBody, {
      signal: controller.signal,
      onWait: () => controller.abort(),
    });
    const aborted = await settle(pending).catch((e: unknown) => e);
    expect(aborted).toBeInstanceOf(KashAbortedError);
    expect(aborting).toHaveBeenCalledOnce();
  });

  it('wait false sends once', async () => {
    const fetchSpy = sequence(provisioning);
    const err = await settle(
      client(fetchSpy).accounts.issueKey(SIGNUP_ID, keyBody, { wait: false })
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(KashConflictError);
    expect((err as KashConflictError).code).toBe('ACCOUNT_PROVISIONING');
    expect(fetchSpy).toHaveBeenCalledOnce();
  });

  it('refuses a bad signupId, timing or scopes before sending', async () => {
    const fetchSpy = sequence();
    const kash = client(fetchSpy);
    await expect(kash.accounts.issueKey('not-a-uuid', keyBody)).rejects.toMatchObject({
      code: 'SDK_VALIDATION',
    });
    await expect(
      kash.accounts.issueKey(SIGNUP_ID, keyBody, { pollIntervalMs: 0 })
    ).rejects.toMatchObject({
      code: 'SDK_VALIDATION',
    });
    for (const scopes of [
      [],
      ['markets:read', 'markets:read'],
      Array.from({ length: ACCOUNT_KEY_MAX_SCOPES + 1 }, (_, i) => `s:${i}`),
    ]) {
      await expect(kash.accounts.issueKey(SIGNUP_ID, { ...keyBody, scopes })).rejects.toMatchObject(
        {
          code: 'SDK_VALIDATION',
          issues: [{ path: 'scopes' }],
        }
      );
    }
    await expect(kash.accounts.issueKey(SIGNUP_ID, { ...keyBody, name: '' })).rejects.toMatchObject(
      {
        issues: [{ path: 'name' }],
      }
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('sends the scopes asked for, a scope this SDK does not know included', async () => {
    const fetchSpy = sequence(issued);
    await client(fetchSpy).accounts.issueKey(
      SIGNUP_ID,
      { ...keyBody, scopes: ['markets:write', 'future:scope'] },
      { wait: false }
    );
    expect(sent(fetchSpy).body).toEqual({ ...keyBody, scopes: ['markets:write', 'future:scope'] });
  });
});

describe('accounts: replay, recover and revoke', () => {
  it('a 200 replay is returned as replayed, with no key (AS-60)', async () => {
    const fetchSpy = sequence(json(200, { data: REPLAYED, _meta: { ...META, idempotent: true } }));
    const result = await client(fetchSpy).accounts.issueKey(SIGNUP_ID, keyBody, {
      idempotencyKey: 'issue-1',
    });
    expect(result).toEqual({ kind: 'replayed', key: REPLAYED, idempotencyKey: 'issue-1' });
    expect('key' in result.key).toBe(false);
    expect(fetchSpy).toHaveBeenCalledOnce();
  });

  it('a body that does not fit its status is refused: a 201 without a key, a 200 with one, a 202', async () => {
    const cases = [
      json(201, { data: REPLAYED, _meta: { ...META, idempotent: false } }),
      json(200, { data: ISSUED, _meta: { ...META, idempotent: true } }),
      json(202, { data: ISSUED, _meta: { ...META, idempotent: false } }),
    ];
    for (const response of cases) {
      const err = await caught(
        client(sequence(response)).accounts.issueKey(SIGNUP_ID, keyBody, { wait: false })
      );
      expect(err).toBeInstanceOf(KashValidationError);
      expect((err as KashValidationError).code).toBe('SDK_VALIDATION');
      expect(JSON.stringify(err)).not.toContain(ISSUED_KEY);
    }
  });

  it('an added field on the issued key never fails the answer that carries it', async () => {
    const fetchSpy = sequence(
      json(201, {
        data: { ...ISSUED, expiresAt: null, status: 'active' },
        _meta: { ...META, idempotent: false },
      })
    );
    const result = await client(fetchSpy).accounts.issueKey(SIGNUP_ID, keyBody, { wait: false });
    expect(result.kind === 'issued' && result.key.key).toBe(ISSUED_KEY);
  });

  it('recover returns revokedCount', async () => {
    const fetchSpy = sequence(
      json(201, { data: { ...ISSUED, revokedCount: 3 }, _meta: { ...META, idempotent: false } })
    );
    const result = await client(fetchSpy).accounts.recover(SIGNUP_ID, keyBody);
    expect(result.kind).toBe('issued');
    expect(result.kind === 'issued' && result.key.revokedCount).toBe(3);
    expect(result.kind === 'issued' && result.key.key).toBe(ISSUED_KEY);
    const request = sent(fetchSpy);
    expect(request.url.pathname).toBe(`/v1/accounts/${SIGNUP_ID}/recover`);
    expect(request.headers['Idempotency-Key']).toBe(result.idempotencyKey);
    expect(hasApiKeyHeader(request.headers)).toBe(false);

    const replay = sequence(
      json(200, { data: { ...REPLAYED, status: 'revoked' }, _meta: { ...META, idempotent: true } })
    );
    const replayed = await client(replay).accounts.recover(SIGNUP_ID, keyBody);
    expect(replayed).toMatchObject({ kind: 'replayed', key: { status: 'revoked' } });
  });

  it('revokeKey sends the secret alone and resolves on 204', async () => {
    const fetchSpy = sequence(new Response(null, { status: 204 }));
    await expect(
      client(fetchSpy).accounts.revokeKey(SIGNUP_ID, KEY_ID, { accountSecret: SECRET })
    ).resolves.toBeUndefined();
    const request = sent(fetchSpy);
    expect(request.url.pathname).toBe(`/v1/accounts/${SIGNUP_ID}/keys/${KEY_ID}/revoke`);
    expect(request.body).toEqual({ accountSecret: SECRET });
    expect(hasApiKeyHeader(request.headers)).toBe(false);

    const missing = sequence(problem(404, 'RESOURCE_NOT_FOUND'));
    await expect(
      client(missing).accounts.revokeKey(SIGNUP_ID, KEY_ID, { accountSecret: SECRET })
    ).rejects.toBeInstanceOf(KashNotFoundError);
    await expect(
      client(sequence()).accounts.revokeKey(SIGNUP_ID, 'key-1', { accountSecret: SECRET })
    ).rejects.toMatchObject({ code: 'SDK_VALIDATION', issues: [{ path: 'keyId' }] });
  });
});

describe('accounts: the secret and the key never leak (AS-61)', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Every rendering of the error and every hook event, as one string. */
  function everything(err: unknown, hooks: HookLog): string {
    const e = err as Error & { issues?: unknown; extensions?: unknown };
    return [
      e.message,
      String(e),
      JSON.stringify(e),
      JSON.stringify(e.issues ?? null),
      JSON.stringify(e.extensions ?? null),
      JSON.stringify(hooks.events),
    ].join('\n');
  }

  it.each([
    [
      'a malformed secret',
      () => sequence(),
      { accountSecret: `${SECRET.slice(0, 42)}!`, name: 'agent' },
    ],
    [
      'a 201 with key: 42',
      () =>
        sequence(
          json(201, { data: { ...ISSUED, key: 42 }, _meta: { ...META, idempotent: false } })
        ),
      keyBody,
    ],
    [
      'a 201 carrying a key whose other fields the SDK rejects',
      () =>
        sequence(
          json(201, {
            data: { ...ISSUED, createdAt: 'yesterday' },
            _meta: { ...META, idempotent: false },
          })
        ),
      keyBody,
    ],
    [
      'a 201 whose rejected field holds the key itself',
      () =>
        sequence(
          json(201, {
            data: { ...ISSUED, id: ISSUED_KEY },
            _meta: { ...META, idempotent: false },
          })
        ),
      keyBody,
    ],
    ['a 409', () => sequence(problem(409, 'ACTIVE_KEY_LIMIT_REACHED')), keyBody],
    [
      'a 500',
      () => sequence(problem(500, 'INTERNAL_ERROR'), problem(500, 'INTERNAL_ERROR')),
      keyBody,
    ],
    [
      'a network error',
      () => sequence(new TypeError('fetch failed'), new TypeError('fetch failed')),
      keyBody,
    ],
  ] as const)(
    'neither the secret nor the key appears in any error, hook event or toJSON: %s',
    async (_label, fetchFactory, body) => {
      const hooks: HookLog = { events: [] };
      const fetchSpy = fetchFactory();
      const err = await caught(
        client(fetchSpy, { maxRetries: 1 }, hooks).accounts.issueKey(SIGNUP_ID, body, {
          wait: false,
        })
      );
      const rendered = everything(err, hooks);
      expect(rendered).not.toContain(SECRET.slice(0, 42));
      expect(rendered).not.toContain(ISSUED_KEY);
      expect(rendered).not.toContain(ISSUED_KEY.slice('kash_test_'.length));
    }
  );

  it('a malformed secret is refused for every method without echoing it, and nothing is sent', async () => {
    const fetchSpy = sequence();
    const kash = client(fetchSpy);
    const bad = `${SECRET.slice(0, 40)}+/=`;
    const errors = [
      await caught(kash.accounts.signUp({ termsVersion: '2025-06-01', accountSecret: bad })),
      await caught(kash.accounts.issueKey(SIGNUP_ID, { accountSecret: bad, name: 'a' })),
      await caught(kash.accounts.recover(SIGNUP_ID, { accountSecret: bad, name: 'a' })),
      await caught(kash.accounts.revokeKey(SIGNUP_ID, KEY_ID, { accountSecret: bad })),
    ];
    for (const err of errors) {
      expect(err).toBeInstanceOf(KashValidationError);
      expect((err as KashValidationError).code).toBe('SDK_VALIDATION');
      expect((err as KashValidationError).issues).toEqual([
        { path: 'accountSecret', message: 'must be exactly 43 base64url characters' },
      ]);
      expect(JSON.stringify(err)).not.toContain(SECRET.slice(0, 40));
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('a sign-up refused by the API carries no secret', async () => {
    const hooks: HookLog = { events: [] };
    const fetchSpy = sequence(problem(400, 'ACCOUNT_SECRET_INVALID'));
    const err = await caught(
      client(fetchSpy, {}, hooks).accounts.signUp({
        termsVersion: '2025-06-01',
        accountSecret: SECRET,
      })
    );
    expect(everything(err, hooks)).not.toContain(SECRET);
  });

  it('an answer that does not parse leaves none of it in the error', async () => {
    // V8's message quotes the text around the syntax error.
    const garbled = (): Response =>
      new Response(`{"data":{"key":"${ISSUED_KEY}" ${SECRET}`, {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    const kash = client(sequence(garbled, garbled, garbled, garbled));
    const body = { accountSecret: SECRET, name: 'a' };
    for (const call of [
      kash.accounts.issueKey(SIGNUP_ID, body),
      kash.accounts.recover(SIGNUP_ID, body),
      kash.webhooks.rotateSecret(),
    ]) {
      const err = (await caught(call)) as KashValidationError;
      expect(err).toMatchObject({ code: 'SDK_PARSE', statusCode: 201 });
      expect(err.cause).toBeUndefined();
    }
    // Control: an answer with nothing secret in it keeps the parser's error.
    const other = (await caught(kash.balance.get())) as KashValidationError;
    expect(other.code).toBe('SDK_PARSE');
    expect(other.cause).toBeInstanceOf(SyntaxError);
  });
});
