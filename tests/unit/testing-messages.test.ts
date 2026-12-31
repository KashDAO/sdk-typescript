/**
 * `@kashdao/sdk/testing`: the mock client's `social.messages`. It has every
 * method of the real client, its defaults parse as wire answers, and its
 * handlers receive what the real client would send.
 */

import { describe, expect, it } from 'vitest';

import { KashValidationError } from '../../src/errors.js';
import { KashClient } from '../../src/index.js';
import {
  AddedMessagePictureSchema,
  ConversationReadSchema,
  DirectMessageSchema,
  MessageAttachmentLinkSchema,
  MessageConversationSchema,
  MessagePictureUploadSchema,
  MessageRecipientSchema,
  MessageReportSchema,
  SentMessageSchema,
  SupportTicketRequestSchema,
} from '../../src/schemas/messages.js';
import { createMockKashClient } from '../../src/testing/index.js';

const ID = 'AAAAAAAA-1111-4111-8111-111111111111';
const LOWER = ID.toLowerCase();
const text = { type: 'text', text: 'An invented greeting' } as const;

describe('createMockKashClient: social.messages', () => {
  const mock = createMockKashClient().social.messages;

  it('has every method of the real client', () => {
    const real = new KashClient({ apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' });
    const methods = (client: object) =>
      Object.getOwnPropertyNames(Object.getPrototypeOf(client)).filter((n) => n !== 'constructor');
    const { messages } = real.social;
    expect(methods(messages.support)).toContain('openTicket');
    expect(Object.keys(mock).sort()).toEqual([...methods(messages), 'support'].sort());
    expect(Object.keys(mock.support).sort()).toEqual(methods(messages.support).sort());
  });

  it('its defaults are wire-shape-valid and name the ids asked for', async () => {
    expect(SentMessageSchema.parse(await mock.start(ID, text))).toBeDefined();
    expect(SentMessageSchema.parse(await mock.send(ID, text)).conversationId).toBe(LOWER);
    expect(MessageConversationSchema.parse(await mock.conversation(ID)).id).toBe(LOWER);
    const conversations = await mock.conversations();
    expect(conversations.data.map((c) => MessageConversationSchema.parse(c))).toHaveLength(1);
    const messages = await mock.list(ID);
    expect(messages.data.map((m) => DirectMessageSchema.parse(m).conversationId)).toEqual([LOWER]);
    expect(ConversationReadSchema.parse(await mock.markRead(ID, ID)).unreadCount).toBe(0);
    expect(MessageReportSchema.parse(await mock.report(ID, { reason: 'spam' })).messageId).toBe(
      LOWER
    );
    expect(MessageRecipientSchema.parse(await mock.recipient(ID)).person.userId).toBe(LOWER);
    expect(MessageAttachmentLinkSchema.parse(await mock.support.attachment(ID)).id).toBe(LOWER);
    expect(
      MessagePictureUploadSchema.parse(await mock.support.createPictureUpload(ID, 'image/png'))
    ).toBeDefined();
    expect(
      AddedMessagePictureSchema.parse(await mock.support.addPicture(ID, ID)).attachmentId
    ).toBe(LOWER);
    expect(SupportTicketRequestSchema.parse(await mock.support.ticket(ID)).requestId).toBe(LOWER);
    expect(await mock.updateConversation(ID, { muted: true })).toEqual({
      conversationId: LOWER,
      muted: true,
    });
  });

  it('hands a handler the ids in lower case, with the other arguments', async () => {
    const seen: unknown[] = [];
    const { social } = createMockKashClient({
      social: {
        messages: {
          send: (id, message, opts) => {
            seen.push([id, message, opts]);
            return { messageId: LOWER, conversationId: id };
          },
          block: (id) => {
            seen.push(id);
          },
          list: (id, params) => {
            seen.push([id, params]);
            return { data: [], hasMore: true, nextCursor: 'next' };
          },
        },
      },
    });
    await social.messages.send(ID, text, { idempotencyKey: 'k-1' });
    await social.messages.block(ID);
    const page = await social.messages.list(ID, { limit: 5 });
    expect(page.nextCursor).toBe('next');
    expect(seen).toEqual([[LOWER, text, { idempotencyKey: 'k-1' }], LOWER, [LOWER, { limit: 5 }]]);
  });

  it('refuses what the real client refuses before a request', async () => {
    await expect(mock.start('not-an-id', text)).rejects.toBeInstanceOf(KashValidationError);
    await expect(mock.send(ID, text, { idempotencyKey: '' })).rejects.toThrow();
    await expect(mock.list(ID, { limit: 0 })).rejects.toThrow();
  });
});
