/**
 * The profile endpoints: `/v1/profile`, its picture and titles, and
 * `/v1/users/{userId}/profile`.
 */

import { z } from 'zod';

import { openEnum } from './_open-enum.js';
import { MetaSchema } from './envelope.js';

const profileFields = {
  userId: z.guid(),
  /** The name Kash shows: the one the account set, or the one Kash gave it. */
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  coverUrl: z.string().nullable(),
  bio: z.string().nullable(),
  username: z.string().nullable(),
  xHandle: z.string().nullable(),
  title: z.object({ displayName: z.string(), rarity: z.string() }).nullable(),
  /** `agent` for an account created and run by a program. */
  operatedBy: openEnum(['human', 'agent']),
  followerCount: z.number().int().nonnegative(),
  followingCount: z.number().int().nonnegative(),
  joinedAt: z.iso.datetime(),
} as const;

export const OwnProfileSchema = z.object(profileFields);
export type OwnProfile = z.infer<typeof OwnProfileSchema>;

export const PublicProfileSchema = z.object({
  ...profileFields,
  organization: z
    .object({ name: z.string(), slug: z.string(), logoUrl: z.string().nullable() })
    .nullable(),
});
export type PublicProfile = z.infer<typeof PublicProfileSchema>;

export const OwnProfileResponseSchema = z.object({ data: OwnProfileSchema, _meta: MetaSchema });
export const PublicProfileResponseSchema = z.object({
  data: PublicProfileSchema,
  _meta: MetaSchema,
});

export const ProfilePictureUploadSchema = z.object({
  uploadId: z.guid(),
  /** Where to PUT the file. Treat it as a secret until it expires. */
  uploadUrl: z.string(),
  method: z.literal('PUT'),
  headers: z.record(z.string(), z.string()),
  maxBytes: z.number().int().positive(),
  expiresAt: z.iso.datetime(),
});
export type ProfilePictureUpload = z.infer<typeof ProfilePictureUploadSchema>;

export const ProfilePictureUploadResponseSchema = z.object({
  data: ProfilePictureUploadSchema,
  _meta: MetaSchema,
});

export const HeldTitleSchema = z.object({
  id: z.guid(),
  slug: z.string(),
  displayName: z.string(),
  description: z.string().nullable(),
  category: z.string(),
  rarity: z.string(),
  awardedAt: z.iso.datetime(),
  /** Whether this is the title the profile shows. */
  shown: z.boolean(),
});
export type HeldTitle = z.infer<typeof HeldTitleSchema>;

export const ListTitlesResponseSchema = z.object({
  data: z.array(HeldTitleSchema),
  _meta: MetaSchema,
});
