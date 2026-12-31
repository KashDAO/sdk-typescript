import { describe, expect, it } from 'vitest';

import { KashClient, KashValidationError } from '../../src/index.js';

import { withMeta } from './_test-utils.js';

const ID = '11111111-1111-4111-8111-111111111111';
const PROFILE = {
  userId: ID,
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
  joinedAt: '2026-05-06T07:08:09.000Z',
};
const PUBLIC_PROFILE = { ...PROFILE, organization: null };
const UPLOAD = {
  uploadId: ID,
  uploadUrl: 'https://db.test/upload?token=t',
  method: 'PUT',
  headers: { 'content-type': 'image/png' },
  maxBytes: 5_242_880,
  expiresAt: '2026-05-06T09:08:09.000Z',
};
const TITLE = {
  id: ID,
  slug: 'og',
  displayName: 'OG',
  description: null,
  category: 'achievement',
  rarity: 'epic',
  awardedAt: '2026-05-06T07:08:09.000Z',
  shown: true,
};

/** A client whose API answers `data`, and what it was sent. */
function answering(data: unknown) {
  const sent: { method: string; path: string; body: unknown }[] = [];
  const kash = new KashClient({
    apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    baseUrl: 'https://api.test.local/v1',
    maxRetries: 0,
    fetch: (async (input: string, init: RequestInit) => {
      sent.push({
        method: String(init.method),
        path: new URL(input).pathname,
        body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
      });
      return new Response(JSON.stringify(withMeta({ data })), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as unknown as typeof fetch,
  });
  return { kash, sent };
}

describe('SP-74 ProfileClient', () => {
  it.each([
    ['get', (k: KashClient) => k.social.profile.get(), PROFILE, 'GET', '/v1/profile', undefined],
    [
      'getPublic',
      (k: KashClient) => k.social.profile.getPublic(ID),
      PUBLIC_PROFILE,
      'GET',
      `/v1/users/${ID}/profile`,
      undefined,
    ],
    [
      'update',
      (k: KashClient) => k.social.profile.update({ bio: '' }),
      PROFILE,
      'PATCH',
      '/v1/profile',
      { bio: '' },
    ],
    [
      'createPictureUpload',
      (k: KashClient) => k.social.profile.createPictureUpload('image/png'),
      UPLOAD,
      'POST',
      '/v1/profile/picture-uploads',
      { contentType: 'image/png' },
    ],
    [
      'setPicture',
      (k: KashClient) => k.social.profile.setPicture(ID),
      PROFILE,
      'PUT',
      '/v1/profile/picture',
      { uploadId: ID },
    ],
    [
      'titles',
      (k: KashClient) => k.social.profile.titles(),
      [TITLE],
      'GET',
      '/v1/profile/titles',
      undefined,
    ],
    [
      'setTitle',
      (k: KashClient) => k.social.profile.setTitle(null),
      PROFILE,
      'PUT',
      '/v1/profile/title',
      { titleId: null },
    ],
  ] as const)(
    '%s sends its request and unwraps the answer',
    async (_n, run, data, method, path, body) => {
      const { kash, sent } = answering(data);
      expect(await run(kash)).toEqual(data);
      expect(sent).toEqual([{ method, path, body }]);
    }
  );

  it('refuses an id that is not a uuid before sending anything', async () => {
    const { kash, sent } = answering(PROFILE);
    await expect(kash.social.profile.getPublic('../me')).rejects.toBeInstanceOf(
      KashValidationError
    );
    await expect(kash.social.profile.setPicture('x')).rejects.toBeInstanceOf(KashValidationError);
    await expect(kash.social.profile.setTitle('x')).rejects.toBeInstanceOf(KashValidationError);
    expect(sent).toEqual([]);
  });
});
