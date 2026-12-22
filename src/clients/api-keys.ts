/**
 * `apiKeys` sub-client: what a key may do to itself.
 *
 * A key can revoke only itself: no method takes another key's id with a key.
 * To revoke one of the account's other keys, use the Kash app, or
 * `accounts.revokeKey()` with the account secret for an agent account.
 */

import { z } from 'zod';

import { KashAuthenticationError } from '../errors.js';
import { transportOverrides, type RequestOverrides } from '../internal/request-options.js';

import type { KashHttpClient } from '../internal/http.js';

/** `204 No Content`: the route sends no body. */
const NoContentSchema = z.undefined();

export class ApiKeysClient {
  constructor(private readonly http: KashHttpClient) {}

  /**
   * `DELETE /v1/auth/api-keys/me`: revoke the key this client sends. Any user
   * key may revoke itself, whatever its scopes; a partner key is refused.
   *
   * Resolves once the key is revoked. A `401 API_KEY_REVOKED` also resolves:
   * the key is already revoked, for example by a retried call whose first
   * answer was lost. Every other error is thrown, `API_KEY_INVALID` included.
   * The key stops authenticating within 60 seconds; requests made with it
   * after that answer `401 API_KEY_REVOKED`.
   *
   * @example
   * ```ts
   * await kash.apiKeys.revokeSelf();
   * ```
   */
  async revokeSelf(opts: RequestOverrides = {}): Promise<void> {
    try {
      await this.http.request({
        path: '/auth/api-keys/me',
        method: 'DELETE',
        schema: NoContentSchema,
        ...transportOverrides(opts),
      });
    } catch (err) {
      if (err instanceof KashAuthenticationError && err.code === 'API_KEY_REVOKED') return;
      throw err;
    }
  }
}
