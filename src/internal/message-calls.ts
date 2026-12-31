/** The requests that `social.messages` and its groups make. */

import { transportOverrides, type RequestOverrides } from './request-options.js';

import type { KashHttpClient } from './http.js';
import type { z } from 'zod';

/**
 * Options for a write that must happen once. The SDK keys every POST it sends,
 * so its own retries never send twice. Pass your own `idempotencyKey` to make
 * a retry of the whole call safe too, after a crash or from another process.
 */
export type SendMessageOptions = RequestOverrides & {
  /** Sent as `Idempotency-Key`. Up to 255 characters of `[A-Za-z0-9_\-:.]`. */
  readonly idempotencyKey?: string;
};

/** A POST that sends the caller's idempotency key when it gives one. */
export async function keyedPost<T>(
  http: KashHttpClient,
  path: string,
  schema: z.ZodType<{ data: T }>,
  body: object,
  opts: SendMessageOptions
): Promise<T> {
  const { idempotencyKey, ...rest } = opts;
  const result = await http.request({
    path,
    method: 'POST',
    schema,
    body,
    ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
    ...transportOverrides(rest),
  });
  return result.data;
}

export async function call<T>(
  http: KashHttpClient,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  schema: z.ZodType<{ data: T }>,
  opts: RequestOverrides,
  body?: object
): Promise<T> {
  const result = await http.request({
    path,
    method,
    schema,
    ...(body === undefined ? {} : { body }),
    ...transportOverrides(opts),
  });
  return result.data;
}
