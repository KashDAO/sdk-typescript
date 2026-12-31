/**
 * `kash.social.notifications` against a stubbed `fetch`: what each method sends,
 * what it refuses before sending, and that a change is always keyed.
 */
import { describe, expect, it, vi } from 'vitest';

import { KASH_ERROR_CODE } from '../../src/error-codes.js';
import {
  KashAuthorizationError,
  KashConflictError,
  KashValidationError,
} from '../../src/errors.js';
import { KashClient } from '../../src/index.js';
import { createMockKashClient } from '../../src/testing/index.js';

import { META, WRITE_META } from './_test-utils.js';

const ID = '11111111-1111-4111-8111-11111111111a';

const counts = { totalCount: 4, unreadCount: 2, highPriorityUnreadCount: 1 };

type Sent = { call: string; key: string | null; body: unknown };

function client(...answers: { status?: number; body: unknown }[]): {
  kash: KashClient;
  sent: Sent[];
} {
  const sent: Sent[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    sent.push({
      call: `${init?.method ?? 'GET'} ${url.pathname}${decodeURIComponent(url.search)}`,
      key: new Headers(init?.headers).get('idempotency-key'),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const next = answers.shift();
    if (next === undefined) throw new Error('no answer queued');
    return new Response(JSON.stringify(next.body), {
      status: next.status ?? 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  const kash = new KashClient({
    apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    baseUrl: 'https://api.test.local/v1',
    fetch: fetchImpl as typeof fetch,
    maxRetries: 0,
    conditionalRequests: false,
  });
  return { kash, sent };
}
const page = (cursor: string | null): { body: unknown } => ({
  body: { data: [], pagination: { cursor, hasMore: cursor !== null, limit: 50 }, _meta: META },
});
const answer = (data: unknown): { body: unknown } => ({ body: { data, _meta: WRITE_META } });
const preferences = {
  push: { enabled: false, types: { direct_message: true, something_new: true } },
  competitions: null,
};

describe('kash.social.notifications', () => {
  it('NK-01: lists with the filters it was given, and nothing it was not', async () => {
    const { kash, sent } = client(page(null), page(null));
    await kash.social.notifications.list();
    await kash.social.notifications.list({
      cursor: 'next',
      limit: 10,
      unread: true,
      types: ['system', 'trade_failed'],
      priority: ['high', 'urgent'],
      since: '2026-12-22T10:00:00.000Z',
    });
    expect(sent.map(({ call }) => call)).toEqual([
      'GET /v1/notifications?limit=50',
      'GET /v1/notifications?cursor=next&limit=10&unread=true&types=system,trade_failed&priority=high,urgent&since=2026-12-22T10:00:00.000Z',
    ]);
  });

  it('NK-02: sends each change keyed, and returns what it changed', async () => {
    const { kash, sent } = client(
      answer({ notificationId: ID, read: true, changed: false }),
      answer({ markedCount: 3 }),
      answer({ notificationId: ID, deleted: true }),
      answer({ deletedCount: 7, keptCount: 2 }),
      answer(preferences)
    );
    expect(await kash.social.notifications.markRead(ID)).toBe(false);
    expect(await kash.social.notifications.markAllRead()).toEqual({ markedCount: 3 });
    expect(await kash.social.notifications.delete(ID)).toBe(true);
    expect(await kash.social.notifications.clear()).toEqual({ deletedCount: 7, keptCount: 2 });
    const change = { push: { enabled: false } };
    expect(
      await kash.social.notifications.updatePreferences(change, {
        idempotencyKey: 'push-off-000001',
      })
    ).toEqual(preferences);
    expect(sent.map(({ call }) => call)).toEqual([
      `POST /v1/notifications/${ID}/read`,
      'POST /v1/notifications/read-all',
      `DELETE /v1/notifications/${ID}`,
      'DELETE /v1/notifications',
      'PATCH /v1/notifications/preferences',
    ]);
    for (const { call, key } of sent) expect(key, call).toMatch(/.{12,}/);
    expect(sent.at(-1)).toMatchObject({ key: 'push-off-000001', body: change });
  });

  it('NK-03: reads the counts and the preferences', async () => {
    const { kash, sent } = client(answer(counts), answer(preferences));
    expect(await kash.social.notifications.summary()).toEqual(counts);
    expect(await kash.social.notifications.preferences()).toEqual(preferences);
    expect(sent.map(({ call }) => call)).toEqual([
      'GET /v1/notifications/summary',
      'GET /v1/notifications/preferences',
    ]);
  });

  it('NK-04: gives a refusal its own error', async () => {
    const { kash } = client({
      status: 409,
      body: { status: 409, code: 'NOTIFICATION_PREFERENCE_UNAVAILABLE', title: 'Unavailable' },
    });
    const refused = kash.social.notifications.updatePreferences({
      competitions: { competition_result_in: false },
    });
    await expect(refused).rejects.toBeInstanceOf(KashConflictError);
    await expect(refused).rejects.toMatchObject({ code: 'NOTIFICATION_PREFERENCE_UNAVAILABLE' });
    expect(KASH_ERROR_CODE).toHaveProperty(
      'NOTIFICATION_PREFERENCE_UNAVAILABLE',
      'NOTIFICATION_PREFERENCE_UNAVAILABLE'
    );
  });

  it('NK-08: a notice no key may change is a permission error, with its code', async () => {
    const { kash } = client({
      status: 403,
      body: { status: 403, code: 'NOTIFICATION_PROTECTED', title: 'Notification is protected' },
    });
    const refused = kash.social.notifications.delete(ID);
    await expect(refused).rejects.toBeInstanceOf(KashAuthorizationError);
    await expect(refused).rejects.toMatchObject({ code: 'NOTIFICATION_PROTECTED' });
    expect(KASH_ERROR_CODE).toHaveProperty('NOTIFICATION_PROTECTED', 'NOTIFICATION_PROTECTED');
  });

  it('NK-09: the mock client answers every method, and takes a handler for one', async () => {
    const mock = createMockKashClient({
      social: { notifications: { summary: () => ({ ...counts, unreadCount: 9 }) } },
    }).social.notifications;
    const { kash } = client();
    const methods = Object.getOwnPropertyNames(Object.getPrototypeOf(kash.social.notifications));
    expect(Object.keys(mock).sort()).toEqual(methods.filter((m) => m !== 'constructor').sort());
    expect((await mock.list()).data).toHaveLength(1);
    expect(await mock.summary()).toEqual({ ...counts, unreadCount: 9 });
    expect(await mock.updatePreferences({ push: { enabled: false } })).toMatchObject({
      push: { enabled: false, types: { direct_message: true } },
    });
    await expect(mock.list({ limit: 101 })).rejects.toBeInstanceOf(KashValidationError);
    await expect(mock.list({ types: [] })).rejects.toBeInstanceOf(KashValidationError);
    await expect(mock.delete('../markets')).rejects.toBeInstanceOf(KashValidationError);
  });

  const refusals: readonly [string, (kash: KashClient) => Promise<unknown>][] = [
    ['a page over 100', (kash) => kash.social.notifications.list({ limit: 101 })],
    ['an empty type filter', (kash) => kash.social.notifications.list({ types: [] })],
    ['a type holding a comma', (kash) => kash.social.notifications.list({ types: ['a,b'] })],
    [
      'a failed trade marked read',
      (kash) => kash.social.notifications.markRead(`prediction:${ID}`),
    ],
    ['a path in place of an id', (kash) => kash.social.notifications.delete('../markets')],
  ];
  it.each(refusals)('NK-05: refuses %s before sending anything', async (_name, run) => {
    const { kash, sent } = client();
    await expect(run(kash)).rejects.toBeInstanceOf(KashValidationError);
    expect(sent).toEqual([]);
  });
});
