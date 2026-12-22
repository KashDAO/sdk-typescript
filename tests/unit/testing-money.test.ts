/**
 * The mock client's `withdrawals` and `deposits` (`@kashdao/sdk/testing`,
 * AM-51): the defaults are wire-shape valid, handlers receive what the real
 * client would send, and the real client's client-side checks refuse the
 * same input.
 */

import { describe, expect, it, vi } from 'vitest';

import { KashValidationError } from '../../src/index.js';
import {
  DepositResourceSchema,
  WithdrawalQuoteSchema,
  WithdrawalResourceSchema,
} from '../../src/money.js';
import { createMockKashClient } from '../../src/testing/index.js';

const SOLANA_ADDRESS = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const BODY = {
  amountAtomic: '5000000',
  destination: { network: 'solana', address: SOLANA_ADDRESS },
} as const;

describe('mock withdrawals', () => {
  it('the defaults parse with the wire schemas', async () => {
    const kash = createMockKashClient();
    const quote = await kash.withdrawals.quote({
      amountAtomic: '5000000',
      network: 'solana',
      address: SOLANA_ADDRESS,
    });
    expect(WithdrawalQuoteSchema.safeParse(quote).success).toBe(true);
    const created = await kash.withdrawals.create(BODY);
    expect(WithdrawalResourceSchema.safeParse(created.withdrawal).success).toBe(true);
    expect(created.withdrawal.destination).toEqual(BODY.destination);
    const done = await kash.withdrawals.waitFor(created.withdrawal.withdrawalId);
    expect(done.status).toBe('completed');
    expect(WithdrawalResourceSchema.safeParse(done).success).toBe(true);
  });

  it('a create handler receives the body and the Idempotency-Key the real client would send', async () => {
    const create = vi.fn(
      (_body: unknown, opts: { idempotencyKey: string }) =>
        ({
          withdrawal: WithdrawalResourceSchema.parse({
            withdrawalId: '11111111-2222-4333-8444-555555555555',
            channel: 'user_api',
            apiKeyPrefix: 'kash_test_Ab12',
            amountAtomic: '5000000',
            deliveredAmountAtomic: null,
            minimumDeliveredAtomic: null,
            destination: BODY.destination,
            route: 'solana_transfer',
            status: 'pending',
            transactionHash: null,
            destinationTransactionHash: null,
            errorCode: null,
            errorMessage: null,
            createdAt: '2026-12-20T10:00:00.000Z',
            completedAt: null,
            failedAt: null,
          }),
          outcome: 'created',
          idempotentReplay: false,
          idempotencyKey: opts.idempotencyKey,
        }) as const
    );
    const kash = createMockKashClient({ withdrawals: { create } });
    await kash.withdrawals.create(BODY, { idempotencyKey: 'withdraw-1' });
    expect(create.mock.calls[0]![0]).toEqual(BODY);
    expect(create.mock.calls[0]![1].idempotencyKey).toBe('withdraw-1');
    const generated = await kash.withdrawals.create(BODY);
    expect(generated.idempotencyKey).toMatch(/^[A-Za-z0-9_\-:.]+$/);
  });

  it('refuses what the real client refuses', async () => {
    const kash = createMockKashClient();
    await expect(kash.withdrawals.create({ ...BODY, amountAtomic: '1.5' })).rejects.toBeInstanceOf(
      KashValidationError
    );
    await expect(kash.withdrawals.get('not-a-uuid')).rejects.toBeInstanceOf(KashValidationError);
    await expect(
      kash.withdrawals.waitFor('11111111-2222-4333-8444-555555555555', { pollIntervalMs: 0 })
    ).rejects.toBeInstanceOf(KashValidationError);
  });
});

describe('mock deposits', () => {
  it('the defaults parse with the wire schemas', async () => {
    const kash = createMockKashClient();
    const page = await kash.deposits.list();
    for (const d of page.data) expect(DepositResourceSchema.safeParse(d).success).toBe(true);
    const found = await kash.deposits.waitFor({ minAmountAtomic: '1' });
    expect(BigInt(found.totalAtomic)).toBeGreaterThanOrEqual(1n);
  });

  it('refuses what the real client refuses', async () => {
    const kash = createMockKashClient();
    await expect(kash.deposits.list({ limit: 51 })).rejects.toBeInstanceOf(KashValidationError);
    await expect(kash.deposits.list({ since: 'yesterday' })).rejects.toBeInstanceOf(
      KashValidationError
    );
    await expect(kash.deposits.waitFor({ minAmountAtomic: '0' })).rejects.toBeInstanceOf(
      KashValidationError
    );
    await expect(
      kash.deposits.waitFor({ minAmountAtomic: '1', pollIntervalMs: 1_000 })
    ).rejects.toBeInstanceOf(KashValidationError);
  });

  it('a waitFor handler receives the options', async () => {
    const waitFor = vi.fn(() => ({ deposits: [], totalAtomic: '7' }));
    const kash = createMockKashClient({ deposits: { waitFor } });
    expect(await kash.deposits.waitFor({ minAmountAtomic: '7' })).toEqual({
      deposits: [],
      totalAtomic: '7',
    });
    expect(waitFor).toHaveBeenCalledWith({ minAmountAtomic: '7' });
  });
});
