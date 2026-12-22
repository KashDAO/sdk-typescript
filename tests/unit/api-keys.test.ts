/**
 * `kash.apiKeys.revokeSelf()`: `DELETE /v1/auth/api-keys/me`, the calling key
 * revoking itself.
 */

import { describe, expect, it, vi } from 'vitest';

import {
  KashAuthenticationError,
  KashClient,
  KashServerError,
  KashValidationError,
} from '../../src/index.js';

function problem(status: number, code: string): Response {
  return new Response(JSON.stringify({ type: 'about:blank', title: code, status, code }), {
    status,
    headers: { 'content-type': 'application/problem+json' },
  });
}

function client(fetchSpy: ReturnType<typeof vi.fn>): KashClient {
  return new KashClient({
    apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    baseUrl: 'https://api.test.local/v1',
    fetch: fetchSpy as unknown as typeof fetch,
    maxRetries: 0,
  });
}

describe('ApiKeysClient.revokeSelf', () => {
  it('revokeSelf sends DELETE /auth/api-keys/me and resolves on 204', async () => {
    const fetchSpy = vi.fn(async () => new Response(null, { status: 204 }));
    await expect(client(fetchSpy).apiKeys.revokeSelf()).resolves.toBeUndefined();
    expect(fetchSpy).toHaveBeenCalledOnce();
    const url = new URL(fetchSpy.mock.calls[0]![0] as string);
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    expect(url.pathname).toBe('/v1/auth/api-keys/me');
    expect(init.method).toBe('DELETE');
    expect(init.body).toBeUndefined();
    expect((init.headers as Record<string, string>)['X-API-Key']).toBe(
      'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'
    );
  });

  it('a repeated revokeSelf whose key is already revoked resolves', async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(problem(401, 'API_KEY_REVOKED'));
    const kash = client(fetchSpy);
    await kash.apiKeys.revokeSelf();
    await expect(kash.apiKeys.revokeSelf()).resolves.toBeUndefined();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('revokeSelf rethrows API_KEY_INVALID and every other error', async () => {
    const invalid = vi.fn(async () => problem(401, 'API_KEY_INVALID'));
    const err = await client(invalid)
      .apiKeys.revokeSelf()
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(KashAuthenticationError);
    expect((err as KashAuthenticationError).code).toBe('API_KEY_INVALID');

    const unavailable = vi.fn(async () => problem(503, 'DEPENDENCY_UNAVAILABLE'));
    await expect(client(unavailable).apiKeys.revokeSelf()).rejects.toBeInstanceOf(KashServerError);

    const notFound = vi.fn(async () => problem(404, 'NOT_FOUND'));
    await expect(client(notFound).apiKeys.revokeSelf()).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });

    // A 2xx with a body the route never sends is not a revocation.
    const unexpected = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
    );
    await expect(client(unexpected).apiKeys.revokeSelf()).rejects.toBeInstanceOf(
      KashValidationError
    );
  });
});
