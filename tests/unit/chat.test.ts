/**
 * `kash.social.chat`: the request each method sends and the answer it gives back,
 * against a stubbed `fetch`. Message texts are invented.
 */

import { describe, expect, it, vi } from 'vitest';

import { KashNotFoundError, KashValidationError } from '../../src/errors.js';
import { KashClient } from '../../src/index.js';

import { META } from './_test-utils.js';

const MESSAGE = '22222222-3333-4444-8555-666666666666';
const OTHER = '33333333-4444-4555-8666-777777777777';
const ROOM = `market-${OTHER}`;
const AT = '2026-12-22T10:00:00.000Z';

const room = {
  id: ROOM,
  type: 'market',
  entityId: OTHER,
  title: 'Market Chat',
  messageCount: 1,
  participantCount: 1,
  lastActivityAt: AT,
  lastMessageId: MESSAGE,
  joined: true,
  online: true,
  canPost: true,
  lastReadAt: null,
  unreadCount: 1,
};
const message = {
  id: MESSAGE,
  roomId: ROOM,
  type: 'text',
  text: 'an invented line',
  gif: null,
  replyToMessageId: null,
  sender: {
    userId: OTHER,
    displayName: 'Invented Person',
    username: null,
    avatarUrl: null,
    organization: null,
    agentOperated: false,
  },
  reactions: [],
  createdAt: AT,
  editedAt: null,
};

type Sent = { method: string; path: string; query: string; key: string | null; body: unknown };

/** A client whose `fetch` answers `bodies` in turn, and what it was asked. */
function client(...bodies: unknown[]): { kash: KashClient; sent: Sent[] } {
  const sent: Sent[] = [];
  const fetch = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = new URL(String(input));
    sent.push({
      method: init?.method ?? 'GET',
      path: url.pathname,
      query: url.search,
      key: new Headers(init?.headers).get('idempotency-key'),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    return new Response(JSON.stringify(bodies[sent.length - 1]), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  const kash = new KashClient({
    apiKey: `kash_test_${'a'.repeat(32)}`,
    baseUrl: 'https://api.example.com/v1',
    fetch: fetch as unknown as typeof globalThis.fetch,
  });
  return { kash, sent };
}
const answer = (data: unknown): unknown => ({ data, _meta: META });
const page = (data: unknown[], cursor: string | null): unknown => ({
  data,
  pagination: { cursor, hasMore: cursor !== null, limit: 1 },
  _meta: META,
});

describe('kash.social.chat', () => {
  it('walks rooms and messages page by page', async () => {
    const { kash, sent } = client(page([message], 'next'), page([{ ...message, id: OTHER }], null));
    const ids: string[] = [];
    for await (const item of await kash.social.chat.messages(ROOM, { limit: 1 })) ids.push(item.id);
    expect(ids).toEqual([MESSAGE, OTHER]);
    expect(sent.map((call) => [call.path, call.query])).toEqual([
      [`/v1/chat/rooms/${ROOM}/messages`, '?limit=1'],
      [`/v1/chat/rooms/${ROOM}/messages`, '?cursor=next&limit=1'],
    ]);

    const rooms = client(page([room], null));
    expect((await rooms.kash.social.chat.rooms()).data).toEqual([room]);
    expect(rooms.sent[0]).toMatchObject({ path: '/v1/chat/rooms', query: '?limit=50' });
  });

  it('sends under the caller’s key, or its own', async () => {
    const done = answer({ messageId: MESSAGE, roomId: ROOM, createdAt: AT });
    const { kash, sent } = client(done, done);
    const body = { type: 'text', text: 'an invented line', replyToMessageId: OTHER } as const;
    expect(await kash.social.chat.send(ROOM, body, { idempotencyKey: 'mine-1' })).toEqual({
      messageId: MESSAGE,
      roomId: ROOM,
      createdAt: AT,
    });
    await kash.social.chat.send(ROOM, body);
    expect(sent[0]).toMatchObject({ method: 'POST', key: 'mine-1', body });
    expect(sent[1]?.key).toMatch(/.+/);
  });

  it.each([
    ['room', 'GET', `/rooms/${ROOM}`, room, (k: KashClient) => k.social.chat.room(ROOM), undefined],
    [
      'join',
      'POST',
      `/rooms/${ROOM}/join`,
      { roomId: ROOM, online: true },
      (k: KashClient) => k.social.chat.join(ROOM),
      undefined,
    ],
    [
      'leave',
      'POST',
      `/rooms/${ROOM}/leave`,
      { roomId: ROOM, online: false },
      (k: KashClient) => k.social.chat.leave(ROOM),
      undefined,
    ],
    [
      'markRead',
      'POST',
      `/rooms/${ROOM}/read`,
      { roomId: ROOM, lastReadAt: AT },
      (k: KashClient) => k.social.chat.markRead(ROOM, MESSAGE),
      { lastReadMessageId: MESSAGE },
    ],
    [
      'edit',
      'PATCH',
      `/messages/${MESSAGE}`,
      { messageId: MESSAGE, roomId: ROOM, editedAt: AT },
      (k: KashClient) => k.social.chat.edit(MESSAGE, 'changed'),
      { text: 'changed' },
    ],
  ])('%s asks for what it says', async (_name, method, path, data, run, body) => {
    const { kash, sent } = client(answer(data));
    expect(await run(kash)).toEqual(data);
    expect(sent[0]).toMatchObject({ method, path: `/v1/chat${path}` });
    expect(sent[0]?.body).toEqual(body);
  });

  it('deletes, reacts and unreacts, with the emoji encoded in the path', async () => {
    const reaction = (reacted: boolean) => answer({ messageId: MESSAGE, emoji: '🔥', reacted });
    const { kash, sent } = client(
      answer({ messageId: MESSAGE, deleted: true }),
      reaction(true),
      reaction(false),
      reaction(false)
    );
    await kash.social.chat.delete(MESSAGE);
    await kash.social.chat.react(MESSAGE, '🔥');
    await kash.social.chat.unreact(MESSAGE, '🔥');
    // Starts with a plain #, which would end the path.
    await kash.social.chat.unreact(MESSAGE, '#️⃣');
    expect(sent.map((call) => [call.method, call.path, call.body])).toEqual([
      ['DELETE', `/v1/chat/messages/${MESSAGE}`, undefined],
      ['POST', `/v1/chat/messages/${MESSAGE}/reactions`, { emoji: '🔥' }],
      ['DELETE', `/v1/chat/messages/${MESSAGE}/reactions/%F0%9F%94%A5`, undefined],
      ['DELETE', `/v1/chat/messages/${MESSAGE}/reactions/%23%EF%B8%8F%E2%83%A3`, undefined],
    ]);
  });

  it('deletes under the caller’s key, or its own, so a retry is not told the message is gone', async () => {
    const done = answer({ messageId: MESSAGE, deleted: true });
    const { kash, sent } = client(done, done);
    await kash.social.chat.delete(MESSAGE, { idempotencyKey: 'mine-2' });
    await kash.social.chat.delete(MESSAGE);
    expect(sent[0]?.key).toBe('mine-2');
    expect(sent[1]?.key).toMatch(/.+/);
  });

  it('refuses a message id that is not one before any request', async () => {
    const { kash, sent } = client();
    await expect(kash.social.chat.edit('nope', 'changed')).rejects.toBeInstanceOf(
      KashValidationError
    );
    expect(sent).toEqual([]);
  });

  it('raises a closed room as not found', async () => {
    const fetch = async (): Promise<Response> =>
      new Response(
        JSON.stringify({
          type: 'https://docs.kash.bot/errors/CHAT_ROOM_NOT_AVAILABLE',
          title: 'Chat room not available',
          status: 404,
          code: 'CHAT_ROOM_NOT_AVAILABLE',
        }),
        { status: 404, headers: { 'content-type': 'application/problem+json' } }
      );
    const kash = new KashClient({
      apiKey: `kash_test_${'a'.repeat(32)}`,
      baseUrl: 'https://api.example.com/v1',
      fetch: fetch as unknown as typeof globalThis.fetch,
    });
    await expect(kash.social.chat.room(ROOM)).rejects.toBeInstanceOf(KashNotFoundError);
  });
});
