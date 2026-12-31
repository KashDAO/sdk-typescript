/**
 * What the `follows`, `feeds` and `bookmarks` clients check and send alike.
 */

import { KashValidationError } from '../errors.js';

import { chooseIdempotencyKey } from './account-checks.js';
import { canonicalUuid, transportOverrides, type RequestOverrides } from './request-options.js';

/** Where a social list starts and how much of it a page holds. */
export type SocialPageParams = {
  /** Opaque cursor from a previous page's `nextCursor`. */
  readonly cursor?: string;
  /** Page size: 1 to 50, default 20, unless the method says otherwise. */
  readonly limit?: number;
};

/** Options for a social change. */
export type SocialWriteOptions = RequestOverrides & {
  /** Names this change, so a repeat of the call is answered from the first. */
  readonly idempotencyKey?: string;
};

export type PageSize = { readonly byDefault: number; readonly max: number };
export const SHORT_PAGE: PageSize = { byDefault: 20, max: 50 };
export const LONG_PAGE: PageSize = { byDefault: 50, max: 100 };
/** `GET /v1/messages/recipients`. */
export const PEOPLE_PAGE: PageSize = { byDefault: 50, max: 50 };

/** The page size to ask for: `limit` within the route's bounds, or its default. */
export function socialPageLimit(limit: number | undefined, label: string, size: PageSize): number {
  if (limit === undefined) return size.byDefault;
  if (!Number.isInteger(limit) || limit < 1 || limit > size.max) {
    throw invalid('limit', `${label}: limit must be a whole number from 1 to ${size.max}.`);
  }
  return limit;
}

/** `ids` as distinct UUIDs in the API's form, no more than `max`. */
export function distinctUuids(ids: readonly string[], field: string, max: number): string[] {
  const distinct = [...new Set(ids.map((id) => canonicalUuid(id, field)))];
  if (distinct.length > max) throw invalid(field, `${field} takes at most ${max} ids.`);
  return distinct;
}

export function invalid(path: string, message: string): KashValidationError {
  return new KashValidationError(message, {
    code: 'SDK_VALIDATION',
    issues: [{ path, message }],
  });
}

/**
 * The options of a change, always with a key: without one, a retry of an
 * unfollow whose answer was lost would be told `NOT_FOLLOWING`.
 */
export function socialWrite(
  label: string,
  opts: SocialWriteOptions
): RequestOverrides & { readonly idempotencyKey: string } {
  return {
    ...transportOverrides(opts),
    idempotencyKey: chooseIdempotencyKey(label, opts.idempotencyKey),
  };
}
