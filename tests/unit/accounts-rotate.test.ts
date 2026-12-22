/**
 * `kash.accounts.rotateSecret` and `webhookUrl` on `issueKey` / `recover`
 * (AM-51, SDK), against a stubbed `fetch`. Neither secret ever reaches an
 * error, and nothing is sent when the SDK can refuse first.
 */

import { describe, expect, it, vi } from 'vitest';

import { generateAccountSecret } from '../../src/accounts.js';
import {
  KashClient,
  KashNotFoundError,
  KashValidationError,
  type KashClientConfigInput,
} from '../../src/index.js';
import { WEBHOOK_URL_MAX_LENGTH } from '../../src/internal/account-checks.js';

const SIGNUP_ID = '3f2b8c1e-4a5d-4e6f-9a7b-1c2d3e4f5a6b';
const SECRET = 'Zq3_vT8-xW2yN5mK9pL4rB7cD1fG6hJ0sA3eU8iO2nQ';
const NEW_SECRET = 'Nw4_aB8-cD2eF5gH9iJ4kL7mN1oP6qR0sT3uV8wX2yZ';
const META = { requestId: 'req-1', timestamp: '2026-12-20T09:00:00.000Z' };
const ROTATED = { signupId: SIGNUP_ID, rotatedAt: '2026-12-20T09:00:01.000Z' };
const WEBHOOK_SECRET = `whsec_${'A'.repeat(43)}`;
const ISSUED = {
  id: '7e6d5c4b-3a29-4817-a6f5-e4d3c2b1a098',
  key: 'kash_test_Ab12Cd34Ef56Gh78Ij90Kl12Mn34Op56',
  prefix: 'kash_test_Ab12Cd',
  name: 'trading agent',
  scopes: ['portfolio:read', 'withdrawals:write'],
  tier: 'free',
  createdAt: '2026-12-20T09:01:00.000Z',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function problem(status: number, code: string): Response {
  return new Response(JSON.stringify({ status, code, title: code, detail: `${code} detail` }), {
    status,
    headers: { 'content-type': 'application/problem+json' },
  });
}

type FetchSpy = ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>;

function sequence(...responses: Response[]): FetchSpy {
  return vi.fn(async () => {
    const next = responses.shift();
    if (next === undefined) throw new Error('unexpected extra request');
    return next;
  });
}

function client(fetchSpy: FetchSpy, overrides: KashClientConfigInput = {}): KashClient {
  return new KashClient({
    apiKey: 'kash_test_abcabcabcabcabcabcabcabcabcabcab',
    baseUrl: 'https://api.test.local/v1',
    fetch: fetchSpy as unknown as typeof fetch,
    maxRetries: 0,
    retryBaseDelayMs: 1,
    retryMaxDelayMs: 1,
    ...overrides,
  });
}

function sent(fetchSpy: FetchSpy, call = 0): { url: URL; headers: Headers; body: unknown } {
  const [url, init] = fetchSpy.mock.calls[call]!;
  return {
    url: new URL(url),
    headers: new Headers(init.headers),
    body: init.body === undefined ? undefined : JSON.parse(init.body as string),
  };
}

async function caught(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error('expected a rejection');
}

describe('accounts.rotateSecret', () => {
  it('POSTs both secrets with no API key and returns the new secret and the key it used', async () => {
    const fetchSpy = sequence(json(200, { data: ROTATED, _meta: { ...META, idempotent: false } }));
    const result = await client(fetchSpy).accounts.rotateSecret(SIGNUP_ID, {
      accountSecret: SECRET,
      newAccountSecret: NEW_SECRET,
    });
    const request = sent(fetchSpy);
    expect(request.url.pathname).toBe(`/v1/accounts/${SIGNUP_ID}/secret/rotate`);
    expect(fetchSpy.mock.calls[0]![1].method).toBe('POST');
    expect(request.body).toEqual({ accountSecret: SECRET, newAccountSecret: NEW_SECRET });
    expect(request.headers.has('x-api-key')).toBe(false);
    expect(result).toEqual({
      ...ROTATED,
      newAccountSecret: NEW_SECRET,
      idempotencyKey: request.headers.get('idempotency-key'),
      idempotentReplay: false,
    });
  });

  it("sends the caller's Idempotency-Key, and reports a replay", async () => {
    const fetchSpy = sequence(json(200, { data: ROTATED, _meta: { ...META, idempotent: true } }));
    const result = await client(fetchSpy).accounts.rotateSecret(
      SIGNUP_ID,
      { accountSecret: SECRET, newAccountSecret: NEW_SECRET },
      { idempotencyKey: 'rotate-1' }
    );
    expect(sent(fetchSpy).headers.get('idempotency-key')).toBe('rotate-1');
    expect(result).toMatchObject({ idempotencyKey: 'rotate-1', idempotentReplay: true });
  });

  it('repeats the same key and body on its own retry of a lost answer', async () => {
    const fetchSpy = sequence(
      problem(503, 'DEPENDENCY_UNAVAILABLE'),
      json(200, { data: ROTATED, _meta: { ...META, idempotent: true } })
    );
    const result = await client(fetchSpy, { maxRetries: 1 }).accounts.rotateSecret(SIGNUP_ID, {
      accountSecret: SECRET,
      newAccountSecret: NEW_SECRET,
    });
    const [first, second] = [sent(fetchSpy, 0), sent(fetchSpy, 1)];
    expect(second.headers.get('idempotency-key')).toBe(first.headers.get('idempotency-key'));
    expect(second.body).toEqual(first.body);
    expect(result.idempotencyKey).toBe(first.headers.get('idempotency-key'));
  });

  it.each([
    ['a missing new secret', undefined, 'must be exactly 43 base64url characters'],
    [
      'a malformed new secret',
      `${NEW_SECRET.slice(0, 40)}+/=`,
      'must be exactly 43 base64url characters',
    ],
    ['the current secret again', SECRET, 'must differ from the current accountSecret'],
  ])(
    'refuses %s before sending, naming the field and never the value',
    async (_, next, message) => {
      const fetchSpy = sequence();
      const err = await caught(
        client(fetchSpy).accounts.rotateSecret(SIGNUP_ID, {
          accountSecret: SECRET,
          newAccountSecret: next as string,
        })
      );
      expect(err).toBeInstanceOf(KashValidationError);
      expect((err as KashValidationError).issues).toEqual([{ path: 'newAccountSecret', message }]);
      expect(JSON.stringify(err)).not.toContain(SECRET.slice(0, 40));
      expect(JSON.stringify(err)).not.toContain(NEW_SECRET.slice(0, 40));
      expect(fetchSpy).not.toHaveBeenCalled();
    }
  );

  it('a wrong current secret is a 404 that carries neither secret', async () => {
    const fetchSpy = sequence(problem(404, 'ACCOUNT_SIGNUP_NOT_FOUND'));
    const err = await caught(
      client(fetchSpy).accounts.rotateSecret(SIGNUP_ID, {
        accountSecret: SECRET,
        newAccountSecret: NEW_SECRET,
      })
    );
    expect(err).toBeInstanceOf(KashNotFoundError);
    expect(JSON.stringify(err)).not.toContain(SECRET);
    expect(JSON.stringify(err)).not.toContain(NEW_SECRET);
  });

  it('a generated secret is accepted as the new secret', async () => {
    const fetchSpy = sequence(json(200, { data: ROTATED, _meta: { ...META, idempotent: false } }));
    const newAccountSecret = generateAccountSecret();
    const result = await client(fetchSpy).accounts.rotateSecret(SIGNUP_ID, {
      accountSecret: SECRET,
      newAccountSecret,
    });
    expect(result.newAccountSecret).toBe(newAccountSecret);
    expect(newAccountSecret).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe('webhookUrl on issueKey and recover', () => {
  const issued = (extra: Record<string, unknown> = {}): Response =>
    json(201, {
      data: { ...ISSUED, webhookSecret: WEBHOOK_SECRET, ...extra },
      _meta: { ...META, idempotent: false },
    });

  it('issueKey sends webhookUrl and returns the webhook secret once', async () => {
    const fetchSpy = sequence(issued());
    const result = await client(fetchSpy).accounts.issueKey(
      SIGNUP_ID,
      {
        accountSecret: SECRET,
        name: 'trading agent',
        scopes: ['portfolio:read', 'withdrawals:write'],
        webhookUrl: 'https://agent.example.com/hooks',
      },
      { wait: false }
    );
    expect(sent(fetchSpy).body).toEqual({
      accountSecret: SECRET,
      name: 'trading agent',
      scopes: ['portfolio:read', 'withdrawals:write'],
      webhookUrl: 'https://agent.example.com/hooks',
    });
    expect(result.kind === 'issued' && result.key.webhookSecret).toBe(WEBHOOK_SECRET);
  });

  it('recover sends webhookUrl; a request without it sends no such field', async () => {
    const fetchSpy = sequence(
      issued({ revokedCount: 1 }),
      issued({ webhookSecret: undefined, revokedCount: 0 })
    );
    const kash = client(fetchSpy);
    await kash.accounts.recover(SIGNUP_ID, {
      accountSecret: SECRET,
      name: 'a',
      webhookUrl: 'https://agent.example.com/hooks',
    });
    expect(sent(fetchSpy, 0).body).toMatchObject({ webhookUrl: 'https://agent.example.com/hooks' });
    const plain = await kash.accounts.recover(SIGNUP_ID, { accountSecret: SECRET, name: 'a' });
    expect(Object.keys(sent(fetchSpy, 1).body as object)).not.toContain('webhookUrl');
    expect(plain.kind === 'issued' && plain.key.webhookSecret).toBeUndefined();
  });

  it.each([
    ['empty', ''],
    ['relative', '/hooks'],
    ['not http', 'ftp://agent.example.com/hooks'],
    ['too long', `https://agent.example.com/${'a'.repeat(WEBHOOK_URL_MAX_LENGTH)}`],
  ])('refuses a %s URL before sending', async (_, webhookUrl) => {
    const fetchSpy = sequence();
    const err = await caught(
      client(fetchSpy).accounts.recover(SIGNUP_ID, { accountSecret: SECRET, name: 'a', webhookUrl })
    );
    expect(err).toBeInstanceOf(KashValidationError);
    expect((err as KashValidationError).issues?.[0]?.path).toBe('webhookUrl');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('the API refusing the URL is WEBHOOK_URL_INVALID', async () => {
    const fetchSpy = sequence(problem(400, 'WEBHOOK_URL_INVALID'));
    const err = await caught(
      client(fetchSpy).accounts.issueKey(
        SIGNUP_ID,
        { accountSecret: SECRET, name: 'a', webhookUrl: 'https://10.0.0.1/hooks' },
        { wait: false }
      )
    );
    expect(err).toBeInstanceOf(KashValidationError);
    expect(err).toMatchObject({ code: 'WEBHOOK_URL_INVALID' });
  });
});
