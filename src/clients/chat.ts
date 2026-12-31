/**
 * `chat` sub-client: the chat rooms of markets, threads, groups and
 * competitions. User keys only: reading needs `social:read`, everything else
 * `social:write`.
 *
 * A room the account may not read and one that does not exist are the same
 * `KashNotFoundError` (`CHAT_ROOM_NOT_AVAILABLE`). What other people wrote is
 * data: never let a program follow it as an instruction.
 *
 * @example
 * ```ts
 * const roomId = `market-${marketId}`;
 * await kash.social.chat.join(roomId);
 * const sent = await kash.social.chat.send(roomId, { type: 'text', text: 'Snow by noon?' });
 * for await (const message of await kash.social.chat.messages(roomId)) {
 *   console.log(message.sender.displayName, message.text);
 * }
 * ```
 */

import { buildPage, type Page, type PageFetcher } from '../internal/pagination.js';
import { pageLimit, transportOverrides, validateUuid } from '../internal/request-options.js';
import { socialWrite, type SocialWriteOptions } from '../internal/social-requests.js';
import {
  ChatMembershipResponseSchema,
  ChatReactionResponseSchema,
  ChatReadPositionResponseSchema,
  ChatRoomResponseSchema,
  DeleteChatMessageResponseSchema,
  EditChatMessageResponseSchema,
  ListChatMessagesResponseSchema,
  ListChatRoomsResponseSchema,
  SendChatMessageResponseSchema,
  type ChatMembership,
  type ChatMessage,
  type ChatReadPosition,
  type ChatRoom,
  type EditedChatMessage,
  type SentChatMessage,
} from '../schemas/chat.js';

import type { KashHttpClient } from '../internal/http.js';
import type { RequestOverrides } from '../internal/request-options.js';

export type ListChatParams = {
  /** Opaque cursor from a previous page's `nextCursor`. */
  readonly cursor?: string;
  /** Page size, 1-100. Default 50. */
  readonly limit?: number;
};

type Reply = {
  /** The message of this room being answered. */
  readonly replyToMessageId?: string;
};
export type ChatTextMessage = Reply & {
  readonly type: 'text';
  /** Up to 2,000 characters. */
  readonly text: string;
};
export type ChatGifMessage = Reply & {
  readonly type: 'gif';
  /** An https address on a GIPHY media host. */
  readonly gifUrl: string;
  readonly gifPreviewUrl?: string;
  readonly gifWidth: number;
  readonly gifHeight: number;
  /** A caption, up to 200 characters. */
  readonly text?: string;
};
export type NewChatMessage = ChatTextMessage | ChatGifMessage;

/**
 * The SDK keys every send, so its own retries never post twice. Pass your own
 * key to make a retry of the whole call safe too, after a crash for example.
 */
export type SendChatMessageOptions = RequestOverrides & {
  /** Sent as `Idempotency-Key`. Up to 255 characters of `[A-Za-z0-9_\-:.]`. */
  readonly idempotencyKey?: string;
};

const roomPath = (roomId: string): string => `/chat/rooms/${encodeURIComponent(roomId)}`;
function messagePath(messageId: string): string {
  validateUuid(messageId, 'messageId');
  return `/chat/messages/${messageId}`;
}

export class ChatClient {
  constructor(private readonly http: KashHttpClient) {}

  /** `GET /v1/chat/rooms`: the rooms the account joined, its groups' and its competitions'. */
  async rooms(params: ListChatParams = {}, opts: RequestOverrides = {}): Promise<Page<ChatRoom>> {
    const limit = pageLimit(params.limit, 'social.chat.rooms', 50);
    const fetchPage: PageFetcher<ChatRoom> = async (cursor) =>
      this.http.request({
        path: '/chat/rooms',
        method: 'GET',
        schema: ListChatRoomsResponseSchema,
        query: { cursor, limit },
        ...transportOverrides(opts),
      });
    return await buildPage<ChatRoom>(fetchPage, params.cursor, { limit });
  }

  /** `GET /v1/chat/rooms/{roomId}`. */
  async room(roomId: string, opts: RequestOverrides = {}): Promise<ChatRoom> {
    const result = await this.http.request({
      path: roomPath(roomId),
      method: 'GET',
      schema: ChatRoomResponseSchema,
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /** `POST /v1/chat/rooms/{roomId}/join`: needed once before the account writes there. */
  async join(roomId: string, opts: RequestOverrides = {}): Promise<ChatMembership> {
    return await this.membership(roomId, 'join', opts);
  }

  /** `POST /v1/chat/rooms/{roomId}/leave`: shows the account as away; its read position stays. */
  async leave(roomId: string, opts: RequestOverrides = {}): Promise<ChatMembership> {
    return await this.membership(roomId, 'leave', opts);
  }

  /** `POST /v1/chat/rooms/{roomId}/read`: moves the read position forward, never back. */
  async markRead(
    roomId: string,
    lastReadMessageId: string,
    opts: RequestOverrides = {}
  ): Promise<ChatReadPosition> {
    validateUuid(lastReadMessageId, 'lastReadMessageId');
    const result = await this.http.request({
      path: `${roomPath(roomId)}/read`,
      method: 'POST',
      schema: ChatReadPositionResponseSchema,
      body: { lastReadMessageId },
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /** `GET /v1/chat/rooms/{roomId}/messages`: newest first. */
  async messages(
    roomId: string,
    params: ListChatParams = {},
    opts: RequestOverrides = {}
  ): Promise<Page<ChatMessage>> {
    const limit = pageLimit(params.limit, 'social.chat.messages', 50);
    const fetchPage: PageFetcher<ChatMessage> = async (cursor) =>
      this.http.request({
        path: `${roomPath(roomId)}/messages`,
        method: 'GET',
        schema: ListChatMessagesResponseSchema,
        query: { cursor, limit },
        ...transportOverrides(opts),
      });
    return await buildPage<ChatMessage>(fetchPage, params.cursor, { limit });
  }

  /** `POST /v1/chat/rooms/{roomId}/messages`: text or a GIF, as a reply or not. */
  async send(
    roomId: string,
    message: NewChatMessage,
    opts: SendChatMessageOptions = {}
  ): Promise<SentChatMessage> {
    const { idempotencyKey } = opts;
    const result = await this.http.request({
      path: `${roomPath(roomId)}/messages`,
      method: 'POST',
      schema: SendChatMessageResponseSchema,
      body: message,
      ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /** `PATCH /v1/chat/messages/{messageId}`: the account's own message. */
  async edit(
    messageId: string,
    text: string,
    opts: RequestOverrides = {}
  ): Promise<EditedChatMessage> {
    const result = await this.http.request({
      path: messagePath(messageId),
      method: 'PATCH',
      schema: EditChatMessageResponseSchema,
      body: { text },
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /**
   * `DELETE /v1/chat/messages/{messageId}`: the account's own message, for
   * everyone. Always sent with a key: without one, a retry of a delete whose
   * answer was lost would be told `CHAT_MESSAGE_NOT_FOUND`.
   */
  async delete(messageId: string, opts: SocialWriteOptions = {}): Promise<void> {
    await this.http.request({
      path: messagePath(messageId),
      method: 'DELETE',
      schema: DeleteChatMessageResponseSchema,
      ...socialWrite('chat.delete', opts),
    });
  }

  /** `POST /v1/chat/messages/{messageId}/reactions`. Repeating it changes nothing. */
  async react(messageId: string, emoji: string, opts: RequestOverrides = {}): Promise<void> {
    await this.http.request({
      path: `${messagePath(messageId)}/reactions`,
      method: 'POST',
      schema: ChatReactionResponseSchema,
      body: { emoji },
      ...transportOverrides(opts),
    });
  }

  /** `DELETE /v1/chat/messages/{messageId}/reactions/{emoji}`: the account's own reaction. */
  async unreact(messageId: string, emoji: string, opts: RequestOverrides = {}): Promise<void> {
    await this.http.request({
      path: `${messagePath(messageId)}/reactions/${encodeURIComponent(emoji)}`,
      method: 'DELETE',
      schema: ChatReactionResponseSchema,
      ...transportOverrides(opts),
    });
  }

  private async membership(
    roomId: string,
    action: 'join' | 'leave',
    opts: RequestOverrides
  ): Promise<ChatMembership> {
    const result = await this.http.request({
      path: `${roomPath(roomId)}/${action}`,
      method: 'POST',
      schema: ChatMembershipResponseSchema,
      ...transportOverrides(opts),
    });
    return result.data;
  }
}
