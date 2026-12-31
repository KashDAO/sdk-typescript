import { describe, expect, it, vi } from 'vitest';

import { KashValidationError } from '../../src/index.js';
import { createMockKashClient } from '../../src/testing/index.js';

const ID = '11111111-1111-4111-8111-111111111111';

describe('the mock client: social.profile', () => {
  it('answers every method with no override', async () => {
    const { profile } = createMockKashClient().social;
    const own = await profile.get();
    expect(own.operatedBy).toBe('agent');
    expect(await profile.getPublic(ID)).toMatchObject({ userId: ID, organization: null });
    expect(await profile.update({ displayName: 'Calm Fox', bio: '' })).toMatchObject({
      displayName: 'Calm Fox',
      bio: null,
    });
    expect((await profile.createPictureUpload('image/webp')).headers).toEqual({
      'content-type': 'image/webp',
    });
    expect((await profile.setPicture(ID)).avatarUrl).toContain(ID);
    const [title] = await profile.titles();
    expect((await profile.setTitle(ID)).title?.displayName).toBe(title?.displayName);
    expect((await profile.setTitle(null)).title).toBeNull();
  });

  it('hands each override its arguments and returns its answer', async () => {
    const own = await createMockKashClient().social.profile.get();
    const other = { ...own, displayName: 'Overridden' };
    const upload = await createMockKashClient().social.profile.createPictureUpload('image/png');
    const overrides = {
      get: vi.fn(() => other),
      getPublic: vi.fn((_userId: string) => ({ ...other, organization: null })),
      update: vi.fn(() => other),
      createPictureUpload: vi.fn(() => ({ ...upload, uploadId: ID })),
      setPicture: vi.fn(() => other),
      titles: vi.fn(() => []),
      setTitle: vi.fn(() => other),
    };
    const { profile } = createMockKashClient({ social: { profile: overrides } }).social;

    expect(await profile.get()).toBe(other);
    expect((await profile.getPublic(ID)).displayName).toBe('Overridden');
    expect(await profile.update({ bio: 'x' })).toBe(other);
    expect((await profile.createPictureUpload('image/gif')).uploadId).toBe(ID);
    expect(await profile.setPicture(ID)).toBe(other);
    expect(await profile.titles()).toEqual([]);
    expect(await profile.setTitle(null)).toBe(other);

    expect(overrides.getPublic).toHaveBeenCalledWith(ID);
    expect(overrides.update).toHaveBeenCalledWith({ bio: 'x' });
    expect(overrides.createPictureUpload).toHaveBeenCalledWith('image/gif');
    expect(overrides.setPicture).toHaveBeenCalledWith(ID);
    expect(overrides.setTitle).toHaveBeenCalledWith(null);
  });

  it('refuses a malformed id as the real client does', async () => {
    const { profile } = createMockKashClient().social;
    await expect(profile.getPublic('../me')).rejects.toBeInstanceOf(KashValidationError);
    await expect(profile.setPicture('x')).rejects.toBeInstanceOf(KashValidationError);
    await expect(profile.setTitle('x')).rejects.toBeInstanceOf(KashValidationError);
  });
});
