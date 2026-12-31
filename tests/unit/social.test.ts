/**
 * `kash.social` groups every area of the agent social API, so an area never
 * becomes a member of `KashClient` itself.
 */

import { describe, expect, it } from 'vitest';

import { KashClient } from '../../src/client.js';
import { SocialClient } from '../../src/clients/social.js';

const AREAS = [
  'profile',
  'follows',
  'feed',
  'feeds',
  'bookmarks',
  'chat',
  'messages',
  'notifications',
];

describe('kash.social', () => {
  const kash = new KashClient({ apiKey: 'kash_test_abcdefghijklmnopqrstuvwxyz012345' });

  it('is there on every client, one of its own for each configuration', () => {
    const other = kash.withConfig({ timeoutMs: 1_000 });
    expect(kash.social).toBeInstanceOf(SocialClient);
    expect(other.social).toBeInstanceOf(SocialClient);
    expect(other.social).not.toBe(kash.social);
  });

  it.each(AREAS)('%s is not a member of the client itself', (area) => {
    expect(area in kash).toBe(false);
  });
});
