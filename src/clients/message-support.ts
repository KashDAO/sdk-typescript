/**
 * `social.messages.support`: reports to Kash Support and the files of the
 * support conversation. Messages in it go through `social.messages.send`.
 */

import { call, keyedPost, type SendMessageOptions } from '../internal/message-calls.js';
import { canonicalUuid } from '../internal/request-options.js';
import {
  AddedMessagePictureResponseSchema,
  MessageAttachmentLinkResponseSchema,
  MessagePictureUploadResponseSchema,
  SupportTicketOpeningResponseSchema,
  SupportTicketRequestResponseSchema,
  type AddedMessagePicture,
  type MessageAttachmentLink,
  type MessagePictureUpload,
  type SupportTicketOpening,
  type SupportTicketRequest,
} from '../schemas/messages.js';

import type { KashHttpClient } from '../internal/http.js';
import type { RequestOverrides } from '../internal/request-options.js';

export class MessageSupportClient {
  constructor(private readonly http: KashHttpClient) {}

  /**
   * `POST /v1/messages/support-tickets`: report a bug or an idea to Kash
   * Support. The ticket opens within a few minutes: pass the `requestId` to
   * `ticket` for its conversation. Up to 5,000 characters.
   */
  async openTicket(
    ticket: { readonly type: 'bug' | 'idea'; readonly description: string },
    opts: SendMessageOptions = {}
  ): Promise<SupportTicketOpening> {
    return await keyedPost(
      this.http,
      '/messages/support-tickets',
      SupportTicketOpeningResponseSchema,
      ticket,
      opts
    );
  }

  /** `GET /v1/messages/support-tickets/{requestId}`: `pending`, `opened` or `failed`. */
  async ticket(requestId: string, opts: RequestOverrides = {}): Promise<SupportTicketRequest> {
    return await call(
      this.http,
      'GET',
      `/messages/support-tickets/${canonicalUuid(requestId, 'requestId')}`,
      SupportTicketRequestResponseSchema,
      opts
    );
  }

  /**
   * `POST /v1/messages/conversations/{id}/picture-uploads`: where to send a
   * picture file. PUT the bytes to `uploadUrl` with exactly the `headers` it
   * answers and without your API key, then call {@link addPicture}.
   */
  async createPictureUpload(
    conversationId: string,
    contentType: 'image/png' | 'image/jpeg' | 'image/webp',
    opts: RequestOverrides = {}
  ): Promise<MessagePictureUpload> {
    return await call(
      this.http,
      'POST',
      `/messages/conversations/${canonicalUuid(conversationId, 'conversationId')}/picture-uploads`,
      MessagePictureUploadResponseSchema,
      opts,
      { contentType }
    );
  }

  /**
   * `POST /v1/messages/conversations/{id}/pictures`: have Kash redraw the file
   * that was sent. Send the `attachmentId` it answers in an `image` message
   * within 24 hours. Safe to repeat: one upload makes one picture. Add a
   * message's pictures one after another: a second at the same time gets a 503.
   */
  async addPicture(
    conversationId: string,
    uploadId: string,
    opts: SendMessageOptions = {}
  ): Promise<AddedMessagePicture> {
    return await keyedPost(
      this.http,
      `/messages/conversations/${canonicalUuid(conversationId, 'conversationId')}/pictures`,
      AddedMessagePictureResponseSchema,
      { uploadId: canonicalUuid(uploadId, 'uploadId') },
      opts
    );
  }

  /** `GET /v1/messages/attachments/{id}`: a 10 minute link to a file of the support conversation. */
  async attachment(
    attachmentId: string,
    opts: RequestOverrides = {}
  ): Promise<MessageAttachmentLink> {
    return await call(
      this.http,
      'GET',
      `/messages/attachments/${canonicalUuid(attachmentId, 'attachmentId')}`,
      MessageAttachmentLinkResponseSchema,
      opts
    );
  }
}
