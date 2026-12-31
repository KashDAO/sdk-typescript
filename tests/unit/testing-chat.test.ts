/**
 * The mock client's `social.chat`: it refuses what the real client refuses,
 * answers a default, and hands a call to its override. Texts are invented.
 */

import { describe, expect, it, vi } from 'vitest';

import { KashValidationError } from '../../src/errors.js';
import {
  ChatMembershipSchema,
  ChatRoomMessageSchema,
  ChatReadPositionSchema,
  ChatRoomSchema,
  EditedChatMessageSchema,
  SentChatMessageSchema,
} from '../../src/schemas/chat.js';
import { createMockKashClient } from '../../src/testing/index.js';

const MESSAGE = '22222222-3333-4444-8555-666666666666';
const ROOM = 'market-33333333-4444-4555-8666-777777777777';
const TEXT = { type: 'text', text: 'an invented line' } as const;

describe('createMockKashClient: social.chat', () => {
  it('answers what the API could answer', async () => {
    const { chat } = createMockKashClient().social;
    const rooms = await chat.rooms();
    const messages = await chat.messages(ROOM);
    expect(ChatRoomSchema.parse(rooms.data[0])).toEqual(rooms.data[0]);
    expect(ChatRoomMessageSchema.parse(messages.data[0])).toMatchObject({ roomId: ROOM });
    expect(ChatRoomSchema.parse(await chat.room(ROOM)).id).toBe(ROOM);
    expect(ChatMembershipSchema.parse(await chat.join(ROOM)).online).toBe(true);
    expect(ChatMembershipSchema.parse(await chat.leave(ROOM)).online).toBe(false);
    expect(ChatReadPositionSchema.parse(await chat.markRead(ROOM, MESSAGE)).roomId).toBe(ROOM);
    expect(SentChatMessageSchema.parse(await chat.send(ROOM, TEXT)).roomId).toBe(ROOM);
    expect(EditedChatMessageSchema.parse(await chat.edit(MESSAGE, 'changed')).messageId).toBe(
      MESSAGE
    );
    await expect(chat.delete(MESSAGE)).resolves.toBeUndefined();
    await expect(chat.react(MESSAGE, '🔥')).resolves.toBeUndefined();
    await expect(chat.unreact(MESSAGE, '🔥')).resolves.toBeUndefined();
  });

  it('hands each call to its override', async () => {
    const send = vi.fn(() => ({
      messageId: MESSAGE,
      roomId: ROOM,
      createdAt: '2026-12-22T10:00:00Z',
    }));
    const react = vi.fn();
    const { chat } = createMockKashClient({
      social: {
        chat: { send, react, rooms: () => ({ data: [], hasMore: true, nextCursor: 'n' }) },
      },
    }).social;
    expect((await chat.send(ROOM, TEXT, { idempotencyKey: 'mine-1' })).messageId).toBe(MESSAGE);
    expect(send).toHaveBeenCalledWith(ROOM, TEXT, { idempotencyKey: 'mine-1' });
    await chat.react(MESSAGE, '🔥');
    expect(react).toHaveBeenCalledWith(MESSAGE, '🔥', {});
    expect((await chat.rooms()).pagination).toMatchObject({ cursor: 'n', hasMore: true });
  });

  it('refuses what the real client refuses', async () => {
    const { chat } = createMockKashClient().social;
    const refused = [
      chat.rooms({ limit: 0 }),
      chat.messages(ROOM, { limit: 101 }),
      chat.markRead(ROOM, 'nope'),
      chat.edit('nope', 'changed'),
      chat.delete('nope'),
      chat.delete(MESSAGE, { idempotencyKey: 'not a key' }),
      chat.react('nope', '🔥'),
      chat.unreact('nope', '🔥'),
      chat.send(ROOM, TEXT, { idempotencyKey: 'not a key' }),
    ];
    for (const call of refused) await expect(call).rejects.toBeInstanceOf(KashValidationError);
  });
});
