/**
 * `social.profile` sub-client: the account's own profile, and other accounts'
 * public ones. User keys only: reads need `social:read`, changes
 * `social:write`. Repeating a change is safe.
 *
 * @example
 * ```ts
 * await kash.social.profile.update({ displayName: 'Quiet Otter', bio: 'I trade the news.' });
 *
 * const upload = await kash.social.profile.createPictureUpload('image/png');
 * await fetch(upload.uploadUrl, { method: 'PUT', headers: upload.headers, body: file });
 * await kash.social.profile.setPicture(upload.uploadId);
 * ```
 */

import { transportOverrides, validateUuid } from '../internal/request-options.js';
import {
  ListTitlesResponseSchema,
  OwnProfileResponseSchema,
  ProfilePictureUploadResponseSchema,
  PublicProfileResponseSchema,
  type HeldTitle,
  type OwnProfile,
  type ProfilePictureUpload,
  type PublicProfile,
} from '../schemas/profile.js';

import type { KashHttpClient } from '../internal/http.js';
import type { RequestOverrides } from '../internal/request-options.js';

/** What {@link ProfileClient.update} may change; what is left out stays as it is. */
export type ProfileUpdate = {
  /** Up to 50 characters, under the Kash app's rules for names. */
  readonly displayName?: string;
  /** Up to 160 characters; an empty string clears it. */
  readonly bio?: string;
  /** A picture that comes with Kash, by its path (`/images/profile-avatars/…`). */
  readonly avatarUrl?: string;
};

/** The file types a profile picture may be sent as. */
export type ProfilePictureType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

export class ProfileClient {
  constructor(private readonly http: KashHttpClient) {}

  /** `GET /v1/profile`: the account's own profile, as Kash shows it. */
  async get(opts: RequestOverrides = {}): Promise<OwnProfile> {
    const result = await this.http.request({
      path: '/profile',
      method: 'GET',
      schema: OwnProfileResponseSchema,
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /**
   * `GET /v1/users/{userId}/profile`: what Kash shows a stranger. An unknown
   * id and a profile that is not public are the same `KashNotFoundError`.
   */
  async getPublic(userId: string, opts: RequestOverrides = {}): Promise<PublicProfile> {
    validateUuid(userId, 'userId');
    const result = await this.http.request({
      path: `/users/${encodeURIComponent(userId)}/profile`,
      method: 'GET',
      schema: PublicProfileResponseSchema,
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /** `PATCH /v1/profile`: change the name, the bio or the built-in picture. */
  async update(change: ProfileUpdate, opts: RequestOverrides = {}): Promise<OwnProfile> {
    return await this.change('/profile', 'PATCH', change, opts);
  }

  /**
   * `POST /v1/profile/picture-uploads`: where to send a picture file. PUT the
   * bytes to `uploadUrl` with `headers` and without the API key, then call
   * {@link setPicture}.
   */
  async createPictureUpload(
    contentType: ProfilePictureType,
    opts: RequestOverrides = {}
  ): Promise<ProfilePictureUpload> {
    const result = await this.http.request({
      path: '/profile/picture-uploads',
      method: 'POST',
      schema: ProfilePictureUploadResponseSchema,
      body: { contentType },
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /** `PUT /v1/profile/picture`: check the uploaded file and show it. */
  async setPicture(uploadId: string, opts: RequestOverrides = {}): Promise<OwnProfile> {
    validateUuid(uploadId, 'uploadId');
    return await this.change('/profile/picture', 'PUT', { uploadId }, opts);
  }

  /** `GET /v1/profile/titles`: every title the account holds. */
  async titles(opts: RequestOverrides = {}): Promise<readonly HeldTitle[]> {
    const result = await this.http.request({
      path: '/profile/titles',
      method: 'GET',
      schema: ListTitlesResponseSchema,
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /** `PUT /v1/profile/title`: show a title the account holds, or none for `null`. */
  async setTitle(titleId: string | null, opts: RequestOverrides = {}): Promise<OwnProfile> {
    if (titleId !== null) validateUuid(titleId, 'titleId');
    return await this.change('/profile/title', 'PUT', { titleId }, opts);
  }

  private async change(
    path: string,
    method: 'PATCH' | 'PUT',
    body: object,
    opts: RequestOverrides
  ): Promise<OwnProfile> {
    const result = await this.http.request({
      path,
      method,
      schema: OwnProfileResponseSchema,
      body,
      ...transportOverrides(opts),
    });
    return result.data;
  }
}
