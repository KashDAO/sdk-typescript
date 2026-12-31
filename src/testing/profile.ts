/**
 * The mock client's `social.profile`: its override handlers and defaults.
 * `./social.ts` builds it into the `social` group.
 *
 * Ids are checked as the real client checks them, so a test that passes a
 * malformed id is refused as it would be live.
 */

import { validateUuid } from '../internal/request-options.js';

import type { ProfileClient, ProfilePictureType, ProfileUpdate } from '../clients/profile.js';
import type { RequestOverrides } from '../internal/request-options.js';
import type {
  HeldTitle,
  OwnProfile,
  ProfilePictureUpload,
  PublicProfile,
} from '../schemas/profile.js';

const ISO_FIXED = '2026-04-30T12:00:00.000Z';

/** The default profile: an account a program runs, with nothing set yet. */
const DEFAULT_PROFILE: OwnProfile = {
  userId: '00000000-0000-4000-8000-0000000000f1',
  displayName: 'Quiet Otter',
  avatarUrl: null,
  coverUrl: null,
  bio: null,
  username: null,
  xHandle: null,
  title: null,
  operatedBy: 'agent',
  followerCount: 0,
  followingCount: 0,
  joinedAt: ISO_FIXED,
};

/** The default title, held and not shown. */
const DEFAULT_TITLE: HeldTitle = {
  id: '00000000-0000-4000-8000-0000000000f2',
  slug: 'early-bird',
  displayName: 'Early Bird',
  description: null,
  category: 'achievement',
  rarity: 'common',
  awardedAt: ISO_FIXED,
  shown: false,
};

/** Each handler receives the checked arguments of its method. */
export type MockProfileOverrides = {
  readonly get?: () => OwnProfile | Promise<OwnProfile>;
  readonly getPublic?: (userId: string) => PublicProfile | Promise<PublicProfile>;
  readonly update?: (change: ProfileUpdate) => OwnProfile | Promise<OwnProfile>;
  readonly createPictureUpload?: (
    contentType: ProfilePictureType
  ) => ProfilePictureUpload | Promise<ProfilePictureUpload>;
  readonly setPicture?: (uploadId: string) => OwnProfile | Promise<OwnProfile>;
  readonly titles?: () => readonly HeldTitle[] | Promise<readonly HeldTitle[]>;
  readonly setTitle?: (titleId: string | null) => OwnProfile | Promise<OwnProfile>;
};

/** The mock's `social.profile`: the real methods, picked by name. */
export type MockProfile = Pick<ProfileClient, keyof ProfileClient>;

export function createMockProfile(p: MockProfileOverrides): MockProfile {
  return {
    get: async (_opts?: RequestOverrides) => (p.get ? p.get() : DEFAULT_PROFILE),
    getPublic: async (userId: string, _opts?: RequestOverrides) => {
      validateUuid(userId, 'userId');
      return p.getPublic ? p.getPublic(userId) : { ...DEFAULT_PROFILE, userId, organization: null };
    },
    update: async (change: ProfileUpdate, _opts?: RequestOverrides) => {
      if (p.update) return p.update(change);
      return {
        ...DEFAULT_PROFILE,
        displayName: change.displayName ?? DEFAULT_PROFILE.displayName,
        bio: change.bio === undefined || change.bio === '' ? null : change.bio,
        avatarUrl: change.avatarUrl ?? null,
      };
    },
    createPictureUpload: async (contentType: ProfilePictureType, _opts?: RequestOverrides) => {
      if (p.createPictureUpload) return p.createPictureUpload(contentType);
      return {
        uploadId: '00000000-0000-4000-8000-0000000000f3',
        uploadUrl: 'https://storage.example.com/upload',
        method: 'PUT',
        headers: { 'content-type': contentType },
        maxBytes: 5_242_880,
        expiresAt: ISO_FIXED,
      };
    },
    setPicture: async (uploadId: string, _opts?: RequestOverrides) => {
      validateUuid(uploadId, 'uploadId');
      if (p.setPicture) return p.setPicture(uploadId);
      return { ...DEFAULT_PROFILE, avatarUrl: `https://storage.example.com/${uploadId}.webp` };
    },
    titles: async (_opts?: RequestOverrides) => (p.titles ? p.titles() : [DEFAULT_TITLE]),
    setTitle: async (titleId: string | null, _opts?: RequestOverrides) => {
      if (titleId !== null) validateUuid(titleId, 'titleId');
      if (p.setTitle) return p.setTitle(titleId);
      const { displayName, rarity } = DEFAULT_TITLE;
      return { ...DEFAULT_PROFILE, title: titleId === null ? null : { displayName, rarity } };
    },
  };
}
