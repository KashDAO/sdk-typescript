/**
 * The mock client's `accounts` (`@kashdao/sdk/testing`): the defaults are
 * wire-shape valid, the handlers receive what the real client would send,
 * and the real client's client-side checks refuse the same input.
 */

import { describe, expect, it, vi } from 'vitest';

import { KashValidationError } from '../../src/index.js';
import {
  AccountSignupSchema,
  IssuedAccountKeySchema,
  RecoveredAccountKeySchema,
} from '../../src/accounts.js';
import {
  createMockKashClient,
  DEFAULT_ACCOUNT_SIGNUP,
  DEFAULT_ISSUED_ACCOUNT_KEY,
} from '../../src/testing/index.js';

const SIGNUP_ID = DEFAULT_ACCOUNT_SIGNUP.signupId;
const KEY_ID = DEFAULT_ISSUED_ACCOUNT_KEY.id;
const SECRET = 'Zq3_vT8-xW2yN5mK9pL4rB7cD1fG6hJ0sA3eU8iO2nQ';

describe('mock accounts', () => {
  it('the default fixtures parse with the wire schemas', () => {
    expect(AccountSignupSchema.safeParse(DEFAULT_ACCOUNT_SIGNUP).success).toBe(true);
    expect(IssuedAccountKeySchema.safeParse(DEFAULT_ISSUED_ACCOUNT_KEY).success).toBe(true);
  });

  it('signUp generates the secret and key when absent and returns them', async () => {
    const result = await createMockKashClient().accounts.signUp({ termsVersion: '2025-06-01' });
    expect(result.signupId).toBe(SIGNUP_ID);
    expect(result.status).toBe('provisioning');
    expect(result.accountSecret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(result.idempotencyKey.length).toBeGreaterThan(0);
    expect(result.idempotentReplay).toBe(false);
  });

  it('a signUp handler receives the secret and Idempotency-Key the real client would send', async () => {
    const signUp = vi.fn(async () => ({
      signupId: SIGNUP_ID,
      status: 'active' as const,
      accountSecret: SECRET,
      idempotencyKey: 'k-1',
      idempotentReplay: true,
    }));
    const kash = createMockKashClient({ accounts: { signUp } });
    await kash.accounts.signUp(
      { termsVersion: '2025-06-01', accountSecret: SECRET },
      { idempotencyKey: 'k-1' }
    );
    expect(signUp).toHaveBeenCalledWith(
      { termsVersion: '2025-06-01', accountSecret: SECRET },
      { idempotencyKey: 'k-1' }
    );
  });

  it('issueKey and recover default to an issued key with the asked name and scopes', async () => {
    const kash = createMockKashClient();
    const issued = await kash.accounts.issueKey(SIGNUP_ID, {
      accountSecret: SECRET,
      name: 'bot',
      scopes: ['markets:read'],
    });
    expect(issued.kind).toBe('issued');
    expect(IssuedAccountKeySchema.parse(issued.key)).toMatchObject({
      name: 'bot',
      scopes: ['markets:read'],
    });

    const recovered = await kash.accounts.recover(SIGNUP_ID, {
      accountSecret: SECRET,
      name: 'bot',
    });
    expect(recovered.kind).toBe('issued');
    expect(RecoveredAccountKeySchema.parse(recovered.key)).toMatchObject({
      revokedCount: 1,
      scopes: DEFAULT_ISSUED_ACCOUNT_KEY.scopes,
    });
  });

  it('refuses what the real client refuses, naming the field and never the secret', async () => {
    const kash = createMockKashClient();
    const bad = `${SECRET.slice(0, 40)}!!!`;
    const refusals = [
      kash.accounts.signUp({ termsVersion: '' }),
      kash.accounts.signUp({ termsVersion: '2025-06-01', accountSecret: bad }),
      kash.accounts.issueKey('not-a-uuid', { accountSecret: SECRET, name: 'bot' }),
      kash.accounts.issueKey(SIGNUP_ID, { accountSecret: SECRET, name: 'bot', scopes: [] }),
      kash.accounts.issueKey(
        SIGNUP_ID,
        { accountSecret: SECRET, name: 'bot' },
        { pollIntervalMs: 0 }
      ),
      kash.accounts.recover(SIGNUP_ID, { accountSecret: bad, name: 'bot' }),
      kash.accounts.revokeKey(SIGNUP_ID, 'key-1', { accountSecret: SECRET }),
      kash.accounts.revokeKey(SIGNUP_ID, KEY_ID, { accountSecret: bad }),
    ];
    for (const refusal of refusals) {
      const err = await refusal.then(
        () => undefined,
        (e: unknown) => e
      );
      expect(err).toBeInstanceOf(KashValidationError);
      expect(JSON.stringify(err)).not.toContain(SECRET.slice(0, 40));
    }
  });

  it('revokeKey resolves by default and a throwing handler stands in for a refusal', async () => {
    await expect(
      createMockKashClient().accounts.revokeKey(SIGNUP_ID, KEY_ID, { accountSecret: SECRET })
    ).resolves.toBeUndefined();
    const refusal = new KashValidationError('refused', { code: 'ACCOUNT_SECRET_INVALID' });
    const kash = createMockKashClient({
      accounts: {
        revokeKey: () => {
          throw refusal;
        },
      },
    });
    await expect(
      kash.accounts.revokeKey(SIGNUP_ID, KEY_ID, { accountSecret: SECRET })
    ).rejects.toBe(refusal);
  });
});
