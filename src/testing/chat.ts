/**
 * The mock client's `social.chat`: its override handlers and their defaults.
 * `createMockKashClient` builds it with {@link createMockChat}.
 */

import { pageLimit, validateUuid } from '../internal/request-options.js';

import { checkOptions, toMockPage, type MockListResult } from './mock-support.js';

import type { ChatClient } from '../clients/chat.js';
import type { Page } from '../internal/pagination.js';
import type { ChatMessage, ChatRoom } from '../schemas/chat.js';

type Handler<Method> = Method extends (...args: infer Args) => Promise<infer Result>
  ? (
      ...args: Args
    ) => Result extends Page<infer Item> ? MockListResult<Item> : Result | Promise<Result>
  : never;

/** One optional handler for each chat method, taking what the real method takes. */
export type MockChatOverrides = {
  readonly [Method in keyof ChatClient]?: Handler<ChatClient[Method]>;
};

/** The mock's `social.chat`: every public method of the real one. */
export type MockChat = Pick<ChatClient, keyof ChatClient>;

const AT = '2026-01-01T00:00:00.000Z';
const ENTITY_ID = '00000000-0000-4000-8000-0000000000c1';
const MESSAGE_ID = '00000000-0000-4000-8000-0000000000c2';

const DEFAULT_ROOM: ChatRoom = {
  id: `market-${ENTITY_ID}`,
  type: 'market',
  entityId: ENTITY_ID,
  title: 'Market Chat',
  messageCount: 1,
  participantCount: 1,
  lastActivityAt: AT,
  lastMessageId: MESSAGE_ID,
  joined: true,
  online: true,
  canPost: true,
  lastReadAt: null,
  unreadCount: 1,
};
const DEFAULT_MESSAGE: ChatMessage = {
  id: MESSAGE_ID,
  roomId: DEFAULT_ROOM.id,
  type: 'text',
  text: 'Mock message',
  gif: null,
  replyToMessageId: null,
  sender: {
    userId: '00000000-0000-4000-8000-0000000000c3',
    displayName: 'Mock Person',
    username: null,
    avatarUrl: null,
    organization: null,
    agentOperated: false,
  },
  reactions: [],
  createdAt: AT,
  editedAt: null,
};

/**
 * Build the mock's `social.chat`. The methods mirror the real client's
 * client-side checks (UUID message ids, the page limit, the key of a send).
 */
export function createMockChat(c: MockChatOverrides): MockChat {
  return {
    rooms: async (params = {}, opts = {}) => {
      const limit = pageLimit(params.limit, 'social.chat.rooms', 50);
      return toMockPage(c.rooms ? await c.rooms(params, opts) : [DEFAULT_ROOM], limit);
    },
    room: async (roomId, opts = {}) => {
      return c.room ? c.room(roomId, opts) : { ...DEFAULT_ROOM, id: roomId };
    },
    join: async (roomId, opts = {}) => {
      return c.join ? c.join(roomId, opts) : { roomId, online: true };
    },
    leave: async (roomId, opts = {}) => {
      return c.leave ? c.leave(roomId, opts) : { roomId, online: false };
    },
    markRead: async (roomId, lastReadMessageId, opts = {}) => {
      validateUuid(lastReadMessageId, 'lastReadMessageId');
      return c.markRead ? c.markRead(roomId, lastReadMessageId, opts) : { roomId, lastReadAt: AT };
    },
    messages: async (roomId, params = {}, opts = {}) => {
      const limit = pageLimit(params.limit, 'social.chat.messages', 50);
      const result = c.messages
        ? await c.messages(roomId, params, opts)
        : [{ ...DEFAULT_MESSAGE, roomId }];
      return toMockPage(result, limit);
    },
    send: async (roomId, message, opts = {}) => {
      checkOptions(opts);
      return c.send
        ? c.send(roomId, message, opts)
        : { messageId: MESSAGE_ID, roomId, createdAt: AT };
    },
    edit: async (messageId, text, opts = {}) => {
      validateUuid(messageId, 'messageId');
      return c.edit
        ? c.edit(messageId, text, opts)
        : { messageId, roomId: DEFAULT_ROOM.id, editedAt: AT };
    },
    delete: async (messageId, opts = {}) => {
      validateUuid(messageId, 'messageId');
      checkOptions(opts);
      await c.delete?.(messageId, opts);
    },
    react: async (messageId, emoji, opts = {}) => {
      validateUuid(messageId, 'messageId');
      await c.react?.(messageId, emoji, opts);
    },
    unreact: async (messageId, emoji, opts = {}) => {
      validateUuid(messageId, 'messageId');
      await c.unreact?.(messageId, emoji, opts);
    },
  };
}
