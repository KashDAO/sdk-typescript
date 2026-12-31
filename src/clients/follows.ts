/**
 * `social.follows`: following people and organisations. User keys only:
 * reads need `social:read`, changes `social:write`.
 *
 * Following someone twice throws `KashConflictError` (`ALREADY_FOLLOWING`),
 * and unfollowing someone the account does not follow `KashNotFoundError`
 * (`NOT_FOLLOWING`). The organisation methods change nothing instead.
 */

import { buildPage, type Page } from '../internal/pagination.js';
import { transportOverrides, validateUuid } from '../internal/request-options.js';
import {
  SHORT_PAGE,
  distinctUuids,
  invalid,
  socialPageLimit,
  socialWrite,
  type SocialPageParams,
  type SocialWriteOptions,
} from '../internal/social-requests.js';
import {
  FollowPageResponseSchema,
  FollowStatusesResponseSchema,
  FollowStatusResponseSchema,
  OrganizationFollowStatusResponseSchema,
  type FollowEntry,
  type FollowStatus,
} from '../schemas/follows.js';

import type { KashHttpClient } from '../internal/http.js';
import type { RequestOverrides } from '../internal/request-options.js';

/** The most people {@link FollowsClient.statuses} asks about in one call. */
export const FOLLOW_STATUS_MAX = 50;

/** The people a status call asks about: distinct ids, at least one. */
export function followStatusIds(userIds: readonly string[]): string[] {
  const ids = distinctUuids(userIds, 'userIds', FOLLOW_STATUS_MAX);
  if (ids.length === 0) throw invalid('userIds', 'follows.statuses: name at least one person.');
  return ids;
}

export class FollowsClient {
  constructor(private readonly http: KashHttpClient) {}

  /** `POST /v1/users/{userId}/follow`: follow a person. */
  async follow(userId: string, opts: SocialWriteOptions = {}): Promise<void> {
    await this.changePerson(userId, 'POST', opts);
  }

  /** `DELETE /v1/users/{userId}/follow`: stop following a person. */
  async unfollow(userId: string, opts: SocialWriteOptions = {}): Promise<void> {
    await this.changePerson(userId, 'DELETE', opts);
  }

  /** `GET /v1/users/{userId}/follow-status`: whether the account follows a person. */
  async isFollowing(userId: string, opts: RequestOverrides = {}): Promise<boolean> {
    validateUuid(userId, 'userId');
    const result = await this.http.request({
      path: `/users/${encodeURIComponent(userId)}/follow-status`,
      method: 'GET',
      schema: FollowStatusResponseSchema,
      ...transportOverrides(opts),
    });
    return result.data.following;
  }

  /** `GET /v1/follows/status`: the same for 1 to 50 people, one answer for each. */
  async statuses(
    userIds: readonly string[],
    opts: RequestOverrides = {}
  ): Promise<readonly FollowStatus[]> {
    const ids = followStatusIds(userIds);
    const result = await this.http.request({
      path: '/follows/status',
      method: 'GET',
      schema: FollowStatusesResponseSchema,
      query: { userIds: ids.join(',') },
      ...transportOverrides(opts),
    });
    return result.data;
  }

  /** `GET /v1/users/{userId}/followers`: who follows a person, newest first. */
  async followers(
    userId: string,
    params: SocialPageParams = {},
    opts: RequestOverrides = {}
  ): Promise<Page<FollowEntry>> {
    return await this.list(userId, 'followers', params, opts);
  }

  /** `GET /v1/users/{userId}/following`: who a person follows, newest first. */
  async following(
    userId: string,
    params: SocialPageParams = {},
    opts: RequestOverrides = {}
  ): Promise<Page<FollowEntry>> {
    return await this.list(userId, 'following', params, opts);
  }

  /** `POST /v1/organizations/{organizationId}/follow`: follow an organisation. */
  async followOrganization(organizationId: string, opts: SocialWriteOptions = {}): Promise<void> {
    await this.changeOrganization(organizationId, 'POST', opts);
  }

  /** `DELETE /v1/organizations/{organizationId}/follow`: stop following one. */
  async unfollowOrganization(organizationId: string, opts: SocialWriteOptions = {}): Promise<void> {
    await this.changeOrganization(organizationId, 'DELETE', opts);
  }

  /** `GET /v1/organizations/{organizationId}/follow-status`. */
  async isFollowingOrganization(
    organizationId: string,
    opts: RequestOverrides = {}
  ): Promise<boolean> {
    validateUuid(organizationId, 'organizationId');
    const result = await this.http.request({
      path: `/organizations/${encodeURIComponent(organizationId)}/follow-status`,
      method: 'GET',
      schema: OrganizationFollowStatusResponseSchema,
      ...transportOverrides(opts),
    });
    return result.data.following;
  }

  private async list(
    userId: string,
    direction: 'followers' | 'following',
    params: SocialPageParams,
    opts: RequestOverrides
  ): Promise<Page<FollowEntry>> {
    validateUuid(userId, 'userId');
    const limit = socialPageLimit(params.limit, `follows.${direction}`, SHORT_PAGE);
    return await buildPage<FollowEntry>(
      async (cursor) =>
        await this.http.request({
          path: `/users/${encodeURIComponent(userId)}/${direction}`,
          method: 'GET',
          schema: FollowPageResponseSchema,
          query: { cursor, limit },
          ...transportOverrides(opts),
        }),
      params.cursor,
      { limit }
    );
  }

  private async changePerson(
    userId: string,
    method: 'POST' | 'DELETE',
    opts: SocialWriteOptions
  ): Promise<void> {
    validateUuid(userId, 'userId');
    await this.http.request({
      path: `/users/${encodeURIComponent(userId)}/follow`,
      method,
      schema: FollowStatusResponseSchema,
      ...socialWrite(method === 'POST' ? 'follows.follow' : 'follows.unfollow', opts),
    });
  }

  private async changeOrganization(
    organizationId: string,
    method: 'POST' | 'DELETE',
    opts: SocialWriteOptions
  ): Promise<void> {
    validateUuid(organizationId, 'organizationId');
    await this.http.request({
      path: `/organizations/${encodeURIComponent(organizationId)}/follow`,
      method,
      schema: OrganizationFollowStatusResponseSchema,
      ...socialWrite(
        method === 'POST' ? 'follows.followOrganization' : 'follows.unfollowOrganization',
        opts
      ),
    });
  }
}
