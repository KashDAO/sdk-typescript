import { describe, expect, it, vi } from 'vitest';

import {
  KASH_ERROR_CODE,
  KashClient,
  KashNotFoundError,
  KashRateLimitError,
  KashValidationError,
} from '../../src/index.js';

import { WRITE_META } from './_test-utils.js';

const ID = 'AAAAAAAA-1111-4111-8111-111111111111';
const LOWER = ID.toLowerCase();
const BASE = 'https://api.test.local/v1';

type Call = { method: string; path: string; body: unknown; key: string | null };

function clientAnswering(status: number, body: unknown) {
  const calls: Call[] = [];
  const fetchSpy = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({
      method: String(init?.method),
      path: String(input).slice(BASE.length),
      body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
      key: new Headers(init?.headers).get('idempotency-key'),
    });
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });
  const kash = new KashClient({
    apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    baseUrl: BASE,
    fetch: fetchSpy as typeof fetch,
    maxRetries: 0,
  });
  return { kash, calls };
}

const answer = (data: unknown) => ({ data, _meta: WRITE_META });
const sent = answer({ messageId: LOWER, conversationId: LOWER });
const text = { type: 'text', text: 'An invented greeting' } as const;

describe('kash.social.messages', () => {
  it('DM-60: a send carries the caller key, or one of its own', async () => {
    const { kash, calls } = clientAnswering(201, sent);
    await kash.social.messages.start(ID, text, { idempotencyKey: 'hello-1' });
    await kash.social.messages.send(ID, { ...text, supportTicketId: LOWER });
    expect(calls[0]).toEqual({
      method: 'POST',
      path: '/messages',
      body: { recipientUserId: LOWER, message: text },
      key: 'hello-1',
    });
    expect(calls[1]).toMatchObject({
      method: 'POST',
      path: `/messages/conversations/${LOWER}/messages`,
      body: { ...text, supportTicketId: LOWER },
    });
    expect(calls[1]?.key).toMatch(/.+/);
    const share = { type: 'share', shareUrl: 'https://app.kash.bot/markets/x/share' } as const;
    await kash.social.messages.send(ID, share);
    expect(calls[2]?.body).toEqual(share);
  });

  it.each([
    [
      'delete',
      (k: KashClient) => k.social.messages.delete(ID),
      { messageId: LOWER, deleted: true },
      'DELETE',
      `/messages/${LOWER}`,
      undefined,
    ],
    [
      'react',
      (k: KashClient) => k.social.messages.react(ID, '👍'),
      { messageId: LOWER, emoji: '👍', reacted: true },
      'POST',
      `/messages/${LOWER}/reactions`,
      { emoji: '👍' },
    ],
    [
      'unreact',
      (k: KashClient) => k.social.messages.unreact(ID, '👍'),
      { messageId: LOWER, emoji: '👍', reacted: false },
      'DELETE',
      `/messages/${LOWER}/reactions/${encodeURIComponent('👍')}`,
      undefined,
    ],
    [
      'report',
      (k: KashClient) => k.social.messages.report(ID, { reason: 'spam' }),
      {
        reportId: LOWER,
        messageId: LOWER,
        status: 'pending',
        createdAt: '2026-05-06T07:08:09.000Z',
      },
      'POST',
      `/messages/${LOWER}/report`,
      { reason: 'spam' },
    ],
    [
      'markRead',
      (k: KashClient) => k.social.messages.markRead(ID, ID),
      { conversationId: LOWER, lastReadMessageId: LOWER, unreadCount: 0 },
      'POST',
      `/messages/conversations/${LOWER}/read`,
      { lastReadMessageId: LOWER },
    ],
    [
      'updateConversation',
      (k: KashClient) => k.social.messages.updateConversation(ID, { muted: true }),
      { conversationId: LOWER, muted: true },
      'PATCH',
      `/messages/conversations/${LOWER}`,
      { muted: true },
    ],
    [
      'block',
      (k: KashClient) => k.social.messages.block(ID),
      { userId: LOWER, blocked: true },
      'POST',
      '/messages/blocks',
      { userId: LOWER },
    ],
    [
      'unblock',
      (k: KashClient) => k.social.messages.unblock(ID),
      { userId: LOWER, blocked: false },
      'DELETE',
      `/messages/blocks/${LOWER}`,
      undefined,
    ],
    [
      'privacy',
      (k: KashClient) => k.social.messages.privacy(),
      { whoCanMessage: 'mutuals' },
      'GET',
      '/messages/privacy',
      undefined,
    ],
    [
      'setPrivacy',
      (k: KashClient) => k.social.messages.setPrivacy('everyone'),
      { whoCanMessage: 'everyone' },
      'PATCH',
      '/messages/privacy',
      { whoCanMessage: 'everyone' },
    ],
    [
      'support.attachment',
      (k: KashClient) => k.social.messages.support.attachment(ID),
      {
        id: LOWER,
        url: 'https://files.test/a?token=x',
        expiresAt: '2026-05-06T07:08:09.000Z',
        mimeType: 'image/png',
        byteSize: 1,
        width: 1,
        height: 1,
      },
      'GET',
      `/messages/attachments/${LOWER}`,
      undefined,
    ],
    [
      'support.createPictureUpload',
      (k: KashClient) => k.social.messages.support.createPictureUpload(ID, 'image/png'),
      {
        uploadId: LOWER,
        uploadUrl: 'https://files.test/u?token=x',
        method: 'PUT',
        headers: { 'content-type': 'image/png' },
        maxBytes: 5_242_880,
        expiresAt: '2026-05-06T07:08:09.000Z',
      },
      'POST',
      `/messages/conversations/${LOWER}/picture-uploads`,
      { contentType: 'image/png' },
    ],
    [
      'support.addPicture',
      (k: KashClient) => k.social.messages.support.addPicture(ID, ID),
      {
        attachmentId: LOWER,
        mimeType: 'image/webp',
        byteSize: 1,
        width: 1,
        height: 1,
        expiresAt: '2026-05-06T07:08:09.000Z',
      },
      'POST',
      `/messages/conversations/${LOWER}/pictures`,
      { uploadId: LOWER },
    ],
    [
      'send, a picture',
      (k: KashClient) => k.social.messages.send(ID, { type: 'image', attachmentIds: [LOWER] }),
      { messageId: LOWER, conversationId: LOWER },
      'POST',
      `/messages/conversations/${LOWER}/messages`,
      { type: 'image', attachmentIds: [LOWER] },
    ],
    [
      'support.openTicket',
      (k: KashClient) =>
        k.social.messages.support.openTicket({ type: 'bug', description: 'It broke' }),
      { requestId: LOWER, status: 'pending' },
      'POST',
      '/messages/support-tickets',
      { type: 'bug', description: 'It broke' },
    ],
    [
      'support.ticket',
      (k: KashClient) => k.social.messages.support.ticket(ID),
      {
        requestId: LOWER,
        type: 'bug',
        status: 'opened',
        failureReason: null,
        conversationId: LOWER,
        supportTicketId: LOWER,
        createdAt: '2026-05-06T07:08:09.000Z',
        updatedAt: '2026-05-06T07:08:09.000Z',
      },
      'GET',
      `/messages/support-tickets/${LOWER}`,
      undefined,
    ],
  ] as const)('DM-60: %s asks for its own route', async (_name, run, data, method, path, body) => {
    const { kash, calls } = clientAnswering(200, answer(data));
    await run(kash);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method, path });
    expect(calls[0]?.body).toEqual(body);
  });

  it('DM-60: lists page with the cursor', async () => {
    const { kash, calls } = clientAnswering(200, {
      data: [],
      pagination: { cursor: null, hasMore: false, limit: 20 },
      _meta: WRITE_META,
    });
    await kash.social.messages.conversations({ cursor: 'c1', archived: true });
    await kash.social.messages.list(ID, { limit: 100 });
    await kash.social.messages.recipients();
    expect(calls.map((call) => call.path)).toEqual([
      '/messages/conversations?cursor=c1&limit=20&archived=true',
      `/messages/conversations/${LOWER}/messages?limit=100`,
      '/messages/recipients?limit=50',
    ]);
  });

  it('DM-60: refuses an id that is not one before any request', async () => {
    const { kash, calls } = clientAnswering(200, sent);
    await expect(kash.social.messages.conversation('../blocks')).rejects.toBeInstanceOf(
      KashValidationError
    );
    expect(calls).toHaveLength(0);
  });

  it.each([
    [404, 'MESSAGE_CONVERSATION_NOT_FOUND', KashNotFoundError],
    [429, 'MESSAGE_NEW_CONVERSATION_LIMIT_REACHED', KashRateLimitError],
  ])('DM-60: %i %s is a typed error', async (status, code, type) => {
    const { kash } = clientAnswering(status, { status, code, title: 'x' });
    const error = await kash.social.messages.start(ID, text).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(type);
    expect(error).toMatchObject({ code });
  });

  it('refuses a page of conversations or people over the API’s 50, before any request', async () => {
    const { kash, calls } = clientAnswering(200, {});
    for (const ask of [
      kash.social.messages.conversations({ limit: 51 }),
      kash.social.messages.recipients({ limit: 51 }),
    ]) {
      await expect(ask).rejects.toThrow('limit must be a whole number from 1 to 50');
    }
    expect(calls).toEqual([]);
  });

  it('a refusal code this SDK does not name reaches the caller as text', async () => {
    // An API older than the SDK still refuses a message for its wording.
    const { kash, calls } = clientAnswering(422, {
      status: 422,
      code: 'MESSAGE_CONTENT_REFUSED',
      detail: 'The message was refused.',
    });
    const err = await kash.social.messages.send(ID, text).catch((e: unknown) => e);
    expect(Object.values(KASH_ERROR_CODE)).not.toContain('MESSAGE_CONTENT_REFUSED');
    expect(err).toBeInstanceOf(KashValidationError);
    expect(err).toMatchObject({ statusCode: 422, code: 'MESSAGE_CONTENT_REFUSED' });
    expect((err as KashValidationError).message).toContain('The message was refused.');
    expect(calls).toHaveLength(1);
  });
});
