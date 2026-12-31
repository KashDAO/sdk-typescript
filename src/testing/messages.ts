/**
 * The mock client's `social.messages`: its override handlers and their
 * defaults. Built by `./social.ts`.
 */

import { canonicalUuid, pageLimit } from '../internal/request-options.js';
import { PEOPLE_PAGE, SHORT_PAGE, socialPageLimit } from '../internal/social-requests.js';

import { checkOptions, toMockPage, type MockListResult } from './mock-support.js';

import type { MessageSupportClient } from '../clients/message-support.js';
import type { MessagesClient } from '../clients/messages.js';
import type { Page } from '../internal/pagination.js';
import type { DirectMessage, MessageConversation, MessagePerson } from '../schemas/messages.js';

type MockSupport = Pick<MessageSupportClient, keyof MessageSupportClient>;

/** The mock's `social.messages`: every public method of the real client. */
export type MockMessages = Omit<Pick<MessagesClient, keyof MessagesClient>, 'support'> & {
  readonly support: MockSupport;
};

type HandlerResult<R> = [R] extends [Page<infer T>] ? MockListResult<T> : R | Promise<R>;

type Handlers<Client> = {
  readonly [K in keyof Client]?: Client[K] extends (...args: infer Args) => Promise<infer R>
    ? (...args: Args) => HandlerResult<R>
    : never;
};

/**
 * One optional handler for each method. It takes the method's arguments, ids
 * in lower case as the real client sends them. A list handler returns the
 * items of one page, or `{ data, hasMore?, nextCursor? }`.
 */
export type MockMessagesOverrides = Handlers<Omit<MessagesClient, 'support'>> & {
  readonly support?: Handlers<MessageSupportClient>;
};

const ISO_FIXED = '2026-04-30T12:00:00.000Z';
const PERSON_ID = 'a2222222-2222-4222-8222-222222222222';
const CONVERSATION_ID = 'a3333333-3333-4333-8333-333333333333';
const MESSAGE_ID = 'a4444444-4444-4444-8444-444444444444';
const REQUEST_ID = 'a5555555-5555-4555-8555-555555555555';
const UPLOAD_ID = 'a7777777-7777-4777-8777-777777777777';
const REPORT_ID = 'a6666666-6666-4666-8666-666666666666';

const PERSON: MessagePerson = {
  userId: PERSON_ID,
  displayName: 'Mock Person',
  username: 'mockperson',
  avatarUrl: null,
  organization: null,
  title: null,
  agentOperated: false,
};

const MESSAGE: DirectMessage = {
  id: MESSAGE_ID,
  conversationId: CONVERSATION_ID,
  senderUserId: PERSON_ID,
  type: 'text',
  text: 'A mock message',
  deleted: false,
  replyTo: null,
  gif: null,
  market: null,
  transfer: null,
  sharedCardTitle: null,
  reactions: [],
  attachments: [],
  supportTicket: null,
  supportDeliveryStatus: null,
  system: null,
  readByRecipient: false,
  createdAt: ISO_FIXED,
};

const CONVERSATION: MessageConversation = {
  id: CONVERSATION_ID,
  kind: 'user',
  person: PERSON,
  canWrite: true,
  blockedByYou: false,
  unreadCount: 1,
  muted: false,
  archived: false,
  lastMessage: MESSAGE,
  lastActivityAt: ISO_FIXED,
  createdAt: ISO_FIXED,
};

/**
 * Build the mock's `social.messages`. The methods mirror the real client's
 * client-side checks: UUID ids sent in lower case, the page limits and the
 * shape of an idempotency key.
 */
export function createMockMessages(m: MockMessagesOverrides): MockMessages {
  const sup = m.support ?? {};
  return {
    start: async (recipientUserId, message, opts) => {
      const id = canonicalUuid(recipientUserId, 'recipientUserId');
      checkOptions(opts);
      if (m.start) return m.start(id, message, opts);
      return { messageId: MESSAGE_ID, conversationId: CONVERSATION_ID };
    },
    send: async (conversationId, message, opts) => {
      const id = canonicalUuid(conversationId, 'conversationId');
      checkOptions(opts);
      if (m.send) return m.send(id, message, opts);
      return { messageId: MESSAGE_ID, conversationId: id };
    },
    conversations: async (params, opts) => {
      const limit = socialPageLimit(params?.limit, 'messages.conversations', SHORT_PAGE);
      return toMockPage(
        m.conversations ? await m.conversations(params, opts) : [CONVERSATION],
        limit
      );
    },
    conversation: async (conversationId, opts) => {
      const id = canonicalUuid(conversationId, 'conversationId');
      if (m.conversation) return m.conversation(id, opts);
      return { ...CONVERSATION, id, lastMessage: { ...MESSAGE, conversationId: id } };
    },
    list: async (conversationId, params, opts) => {
      const id = canonicalUuid(conversationId, 'conversationId');
      const limit = pageLimit(params?.limit, 'messages.list', 50);
      return toMockPage(
        m.list ? await m.list(id, params, opts) : [{ ...MESSAGE, conversationId: id }],
        limit
      );
    },
    markRead: async (conversationId, lastReadMessageId, opts) => {
      const id = canonicalUuid(conversationId, 'conversationId');
      const messageId = canonicalUuid(lastReadMessageId, 'lastReadMessageId');
      if (m.markRead) return m.markRead(id, messageId, opts);
      return { conversationId: id, lastReadMessageId: messageId, unreadCount: 0 };
    },
    updateConversation: async (conversationId, change, opts) => {
      const id = canonicalUuid(conversationId, 'conversationId');
      if (m.updateConversation) return m.updateConversation(id, change, opts);
      return { conversationId: id, ...change };
    },
    delete: async (messageId, opts) => {
      await m.delete?.(canonicalUuid(messageId, 'messageId'), opts);
    },
    react: async (messageId, emoji, opts) => {
      await m.react?.(canonicalUuid(messageId, 'messageId'), emoji, opts);
    },
    unreact: async (messageId, emoji, opts) => {
      await m.unreact?.(canonicalUuid(messageId, 'messageId'), emoji, opts);
    },
    report: async (messageId, report, opts) => {
      const id = canonicalUuid(messageId, 'messageId');
      if (m.report) return m.report(id, report, opts);
      return { reportId: REPORT_ID, messageId: id, status: 'open', createdAt: ISO_FIXED };
    },
    support: {
      openTicket: async (ticket, opts) => {
        checkOptions(opts);
        if (sup.openTicket) return sup.openTicket(ticket, opts);
        return { requestId: REQUEST_ID, status: 'pending' };
      },
      ticket: async (requestId, opts) => {
        const id = canonicalUuid(requestId, 'requestId');
        if (sup.ticket) return sup.ticket(id, opts);
        return {
          requestId: id,
          type: 'bug',
          status: 'pending',
          failureReason: null,
          conversationId: null,
          supportTicketId: null,
          createdAt: ISO_FIXED,
          updatedAt: ISO_FIXED,
        };
      },
      createPictureUpload: async (conversationId, contentType, opts) => {
        const id = canonicalUuid(conversationId, 'conversationId');
        if (sup.createPictureUpload) return sup.createPictureUpload(id, contentType, opts);
        return {
          uploadId: UPLOAD_ID,
          uploadUrl: 'https://files.example.com/upload?token=mock',
          method: 'PUT',
          headers: { 'content-type': contentType },
          maxBytes: 5_242_880,
          expiresAt: ISO_FIXED,
        };
      },
      addPicture: async (conversationId, uploadId, opts) => {
        const id = canonicalUuid(conversationId, 'conversationId');
        const upload = canonicalUuid(uploadId, 'uploadId');
        checkOptions(opts);
        if (sup.addPicture) return sup.addPicture(id, upload, opts);
        return {
          attachmentId: upload,
          mimeType: 'image/webp',
          byteSize: 1024,
          width: 640,
          height: 480,
          expiresAt: ISO_FIXED,
        };
      },
      attachment: async (attachmentId, opts) => {
        const id = canonicalUuid(attachmentId, 'attachmentId');
        if (sup.attachment) return sup.attachment(id, opts);
        return {
          id,
          url: 'https://files.example.com/mock.png',
          expiresAt: ISO_FIXED,
          mimeType: 'image/png',
          byteSize: 1024,
          width: 640,
          height: 480,
        };
      },
    },
    recipients: async (params, opts) => {
      const limit = socialPageLimit(params?.limit, 'messages.recipients', PEOPLE_PAGE);
      return toMockPage(
        m.recipients ? await m.recipients(params, opts) : [{ person: PERSON }],
        limit
      );
    },
    recipient: async (userId, opts) => {
      const id = canonicalUuid(userId, 'userId');
      if (m.recipient) return m.recipient(id, opts);
      return { person: { ...PERSON, userId: id }, canMessage: true, blockedByYou: false };
    },
    block: async (userId, opts) => {
      await m.block?.(canonicalUuid(userId, 'userId'), opts);
    },
    unblock: async (userId, opts) => {
      await m.unblock?.(canonicalUuid(userId, 'userId'), opts);
    },
    privacy: async (opts) => (m.privacy ? m.privacy(opts) : 'everyone'),
    setPrivacy: async (whoCanMessage, opts) => {
      await m.setPrivacy?.(whoCanMessage, opts);
    },
  };
}
