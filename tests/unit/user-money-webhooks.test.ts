/**
 * `constructEvent` for the webhooks a user key receives about its account's
 * money (AM-51, SDK): the withdrawal events' `app` and `user_api` variants and
 * `security.event`. A partner delivery still parses as before, and a body
 * that mixes the two shapes is refused.
 */

import { createHmac } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { KashClient } from '../../src/client.js';
import { KashValidationError } from '../../src/errors.js';
import {
  isUnknownWebhookEvent,
  type ConstructedWebhookEvent,
} from '../../src/schemas/webhook-event.js';

const SECRET = 'whsec_USER_MONEY_TEST';
const TS = 1_700_000_000_000;
const WITHDRAWAL_ID = '11111111-2222-4333-8444-555555555555';
const SOLANA_ADDRESS = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const TX = '5h1QxQ5vN3w3pDrCYCMWgxqbRKZCMsPzVTJgUuEDmnA8';

function sign(body: string): string {
  const v1 = createHmac('sha256', SECRET).update(`${TS}.${body}`).digest('hex');
  return `t=${TS},v1=${v1}`;
}

async function construct(
  type: string,
  data: Record<string, unknown>
): Promise<ConstructedWebhookEvent> {
  const raw = JSON.stringify({
    id: '00000000-0000-0000-0000-0000000000d1',
    type,
    apiVersion: '2026-08-19',
    createdAt: '2026-12-20T10:00:00.000Z',
    data,
  });
  const kash = new KashClient({ apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' });
  return kash.webhooks.constructEvent(raw, sign(raw), SECRET, { nowMs: TS, toleranceMs: 60_000 });
}

const USER_COMMON = {
  withdrawalId: WITHDRAWAL_ID,
  amountAtomic: '5000000',
  deliveredAmountAtomic: null,
  minimumDeliveredAtomic: null,
  destination: { network: 'solana', address: SOLANA_ADDRESS },
};
const USER_API = { channel: 'user_api', apiKeyPrefix: 'kash_test_Ab12' };
const APP = { channel: 'app', apiKeyPrefix: null };
const SUBMITTED = { status: 'pending', submittedAt: '2026-12-20T10:00:00.000Z' };
const COMPLETED = {
  status: 'completed',
  deliveredAmountAtomic: '4990000',
  transactionHash: TX,
  destinationTransactionHash: TX,
  completedAt: '2026-12-20T10:01:00.000Z',
};
const FAILED = {
  status: 'failed',
  errorCode: 'withdrawal_failed',
  errorMessage: 'The transfer did not confirm.',
  failedAt: '2026-12-20T10:01:00.000Z',
};

describe('constructEvent: withdrawal events to a user key', () => {
  it.each([
    ['withdrawal.submitted', SUBMITTED],
    ['withdrawal.completed', COMPLETED],
    ['withdrawal.failed', FAILED],
  ])('%s parses the user_api and the app variant', async (type, body) => {
    for (const channel of [USER_API, APP]) {
      const data = { ...USER_COMMON, ...channel, ...body };
      const event = await construct(type, data);
      expect(isUnknownWebhookEvent(event)).toBe(false);
      expect(event.type).toBe(type);
      expect(event.data).toEqual(data);
    }
  });

  it('narrows on channel to the key that asked', async () => {
    const event = await construct('withdrawal.submitted', {
      ...USER_COMMON,
      ...USER_API,
      ...SUBMITTED,
    });
    if (event.type !== 'withdrawal.submitted' || !('channel' in event.data)) {
      throw new Error('expected a user withdrawal');
    }
    expect(event.data.channel === 'user_api' && event.data.apiKeyPrefix).toBe('kash_test_Ab12');
  });

  it('a key withdrawal whose key no longer exists names no prefix', async () => {
    const event = await construct('withdrawal.submitted', {
      ...USER_COMMON,
      ...USER_API,
      apiKeyPrefix: null,
      ...SUBMITTED,
    });
    expect('channel' in event.data && event.data.channel).toBe('user_api');
    expect('apiKeyPrefix' in event.data && event.data.apiKeyPrefix).toBeNull();
  });

  it('a partner delivery still parses', async () => {
    const data = {
      accountId: '7a1c2e3d-4b5f-4a6e-8d7c-1b2a3c4d5e6f',
      externalId: 'user-8841',
      withdrawalId: WITHDRAWAL_ID,
      amountAtomic: '5000000',
      deliveredAmountAtomic: null,
      minimumDeliveredAtomic: null,
      destination: { network: 'solana', address: SOLANA_ADDRESS },
      ...SUBMITTED,
    };
    expect((await construct('withdrawal.submitted', data)).data).toEqual(data);
  });

  it.each([
    ['an app withdrawal naming a key', { ...USER_COMMON, ...APP, apiKeyPrefix: 'kash_x' }],
    ['a key withdrawal with an empty prefix', { ...USER_COMMON, ...USER_API, apiKeyPrefix: '' }],
    [
      'a user withdrawal naming a partner account',
      { ...USER_COMMON, ...USER_API, accountId: '7a1c2e3d-4b5f-4a6e-8d7c-1b2a3c4d5e6f' },
    ],
  ])('refuses %s', async (_, data) => {
    await expect(
      construct('withdrawal.submitted', { ...data, ...SUBMITTED })
    ).rejects.toBeInstanceOf(KashValidationError);
  });
});

describe('constructEvent: security.event', () => {
  it.each([
    [{ action: 'created', keyPrefix: 'kash_test_Ab12' }],
    [{ action: 'recovered', keyPrefix: 'kash_test_Cd34' }],
    [{ action: 'account_secret_rotated', keyPrefix: null }],
  ])('parses %o', async (fields) => {
    const data = { ...fields, occurredAt: '2026-12-20T10:00:00.000Z' };
    const event = await construct('security.event', data);
    expect(isUnknownWebhookEvent(event)).toBe(false);
    expect(event.type).toBe('security.event');
    expect(event.data).toEqual(data);
  });

  it('parses an action this SDK does not know yet as its string', async () => {
    const data = {
      action: 'key_paused',
      keyPrefix: 'kash_test_Ab12',
      occurredAt: '2026-12-20T10:00:00.000Z',
    };
    const event = await construct('security.event', data);
    expect(event.type === 'security.event' && event.data.action).toBe('key_paused');
  });

  it('refuses a body with no occurredAt', async () => {
    await expect(
      construct('security.event', { action: 'created', keyPrefix: 'kash_test_Ab12' })
    ).rejects.toBeInstanceOf(KashValidationError);
  });
});
