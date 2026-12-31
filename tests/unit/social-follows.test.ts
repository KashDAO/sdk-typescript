/**
 * `kash.social.follows`, `feeds` and `bookmarks` against a stubbed `fetch`:
 * what each method sends, what it refuses before sending, and that a change
 * is always keyed. The mock client has the same areas.
 */
import { describe, expect, it, vi } from 'vitest';

import { KashConflictError, KashValidationError } from '../../src/errors.js';
import { KashClient } from '../../src/index.js';
import { createMockKashClient } from '../../src/testing/index.js';

import { META, WRITE_META } from './_test-utils.js';

const USER = '11111111-1111-4111-8111-11111111111a';
const OTHER = '22222222-2222-4222-8222-22222222222b';

type Sent = { method: string; url: URL; key: string | null; body: unknown };

function client(...answers: { status?: number; body: unknown }[]): {
  kash: KashClient;
  sent: Sent[];
} {
  const sent: Sent[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    sent.push({
      method: init?.method ?? 'GET',
      url: new URL(String(input)),
      key: headers.get('idempotency-key'),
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
    maxRetries: 1,
    conditionalRequests: false,
  });
  return { kash, sent };
}

const person = {
  userId: USER,
  displayName: 'Ana',
  username: null,
  avatarUrl: null,
  organization: null,
  title: null,
  agentOperated: false,
};
const page = (data: unknown[], cursor: string | null = null, limit = 1): { body: unknown } => ({
  body: { data, pagination: { cursor, hasMore: cursor !== null, limit }, _meta: META },
});
const followed = (following: boolean): { body: unknown } => ({
  body: { data: { userId: USER, following }, _meta: WRITE_META },
});

describe('kash.social.follows', () => {
  it('keys a change it was given no key for, and repeats that key when it retries', async () => {
    const down = {
      status: 503,
      body: { status: 503, code: 'DEPENDENCY_UNAVAILABLE', title: 'Unavailable' },
    };
    const { kash, sent } = client(down, followed(false));
    await kash.social.follows.unfollow(USER);
    expect(sent.map((call) => [call.method, call.url.pathname])).toEqual([
      ['DELETE', `/v1/users/${USER}/follow`],
      ['DELETE', `/v1/users/${USER}/follow`],
    ]);
    expect(sent[0]!.key).toMatch(/.{16,}/);
    expect(sent[1]!.key).toBe(sent[0]!.key);
  });

  it("sends the caller's key, and gives a refusal its own error", async () => {
    const { kash, sent } = client({
      status: 409,
      body: { status: 409, code: 'ALREADY_FOLLOWING', title: 'Already following' },
    });
    const refused = kash.social.follows.follow(USER, { idempotencyKey: 'follow-ana-0001' });
    await expect(refused).rejects.toBeInstanceOf(KashConflictError);
    await expect(refused).rejects.toMatchObject({ code: 'ALREADY_FOLLOWING' });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ method: 'POST', key: 'follow-ana-0001' });
  });

  it('asks about each person once', async () => {
    const { kash, sent } = client({
      body: { data: [{ userId: USER, following: true }], _meta: META },
    });
    expect(await kash.social.follows.statuses([USER, USER.toUpperCase()])).toEqual([
      { userId: USER, following: true },
    ]);
    expect(sent[0]!.url.searchParams.get('userIds')).toBe(USER);
  });

  it('walks a list by its cursors', async () => {
    const entry = {
      person,
      followerCount: 3,
      following: false,
      followedAt: '2026-12-22T10:00:00.000Z',
    };
    const { kash, sent } = client(page([entry], 'next'), page([entry]));
    const names: unknown[] = [];
    for await (const row of await kash.social.follows.followers(OTHER, { limit: 1 })) {
      names.push(row.person.displayName);
    }
    expect(names).toEqual(['Ana', 'Ana']);
    expect(sent.map((call) => call.url.search)).toEqual(['?limit=1', '?cursor=next&limit=1']);
  });

  it('follows, unfollows and reads an organisation', async () => {
    const answer = (following: boolean): { body: unknown } => ({
      body: { data: { organizationId: OTHER, following }, _meta: WRITE_META },
    });
    const { kash, sent } = client(answer(true), answer(true), answer(false));
    await kash.social.follows.followOrganization(OTHER);
    expect(await kash.social.follows.isFollowingOrganization(OTHER)).toBe(true);
    await kash.social.follows.unfollowOrganization(OTHER);
    expect(sent.map((call) => `${call.method} ${call.url.pathname}`)).toEqual([
      `POST /v1/organizations/${OTHER}/follow`,
      `GET /v1/organizations/${OTHER}/follow-status`,
      `DELETE /v1/organizations/${OTHER}/follow`,
    ]);
  });
});

describe('kash.social.feeds', () => {
  it('reads each feed from its own path, with the page size it documents', async () => {
    const { kash, sent } = client(...Array.from({ length: 6 }, () => page([])));
    await kash.social.feeds.list();
    await kash.social.feeds.following();
    await kash.social.feeds.discovery();
    await kash.social.feeds.newAccounts();
    await kash.social.feeds.activity(USER);
    await kash.social.bookmarks.list();
    expect(sent.map((call) => call.url.pathname + call.url.search)).toEqual([
      '/v1/feed?limit=20',
      '/v1/feed/following?limit=20',
      '/v1/feed/discovery?limit=20',
      '/v1/feed/new-accounts?limit=20',
      `/v1/users/${USER}/activity?limit=50`,
      '/v1/bookmarks?limit=50',
    ]);
  });

  it('sends one bookmark change, keyed, with each market once', async () => {
    const { kash, sent } = client({
      body: { data: { added: [USER], removed: [] }, _meta: WRITE_META },
    });
    await kash.social.bookmarks.change({ add: [USER, USER.toUpperCase()] });
    expect(sent[0]).toMatchObject({ method: 'PATCH', body: { add: [USER], remove: [] } });
    expect(sent[0]!.key).not.toBeNull();
  });
});

describe('what is refused before anything is sent', () => {
  const many = Array.from(
    { length: 201 },
    (_, n) => `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`
  );
  const cases: readonly [string, (kash: KashClient) => Promise<unknown>][] = [
    ['a follow of no user id', (kash) => kash.social.follows.follow('../markets')],
    ['no one to ask about', (kash) => kash.social.follows.statuses([])],
    ['more than 50 people', (kash) => kash.social.follows.statuses(many.slice(0, 51))],
    ['a page over 50', (kash) => kash.social.follows.followers(USER, { limit: 51 })],
    ['a page of none', (kash) => kash.social.feeds.list({ limit: 0 })],
    ['an activity page over 100', (kash) => kash.social.feeds.activity(USER, { limit: 101 })],
    ['an empty bookmark change', (kash) => kash.social.bookmarks.change({})],
    ['more than 200 markets', (kash) => kash.social.bookmarks.change({ add: many })],
    [
      'a market both added and removed',
      (kash) => kash.social.bookmarks.change({ add: [USER], remove: [USER] }),
    ],
  ];
  it.each(cases)('%s', async (_name, run) => {
    const { kash, sent } = client();
    await expect(run(kash)).rejects.toBeInstanceOf(KashValidationError);
    expect(sent).toEqual([]);
  });
});

describe('the mock client', () => {
  it('has every area, empty by default, with the real checks', async () => {
    const { social } = createMockKashClient();
    await social.follows.follow(USER);
    expect(await social.follows.statuses([USER])).toEqual([{ userId: USER, following: false }]);
    expect((await social.feeds.following()).data).toEqual([]);
    expect(await social.bookmarks.change({ add: [USER] })).toEqual({ added: [USER], removed: [] });
    await expect(social.follows.follow('../markets')).rejects.toBeInstanceOf(KashValidationError);
    await expect(social.feeds.list({ limit: 51 })).rejects.toBeInstanceOf(KashValidationError);
    await expect(social.bookmarks.change({})).rejects.toBeInstanceOf(KashValidationError);
  });

  it('answers with what a test supplies', async () => {
    const { social } = createMockKashClient({
      social: {
        follows: { isFollowing: (userId) => userId === USER },
        bookmarks: { list: () => [{ marketId: OTHER, bookmarkedAt: META.timestamp }] },
      },
    });
    expect(await social.follows.isFollowing(USER)).toBe(true);
    expect(await social.follows.isFollowing(OTHER)).toBe(false);
    expect((await social.bookmarks.list()).data).toHaveLength(1);
  });
});
