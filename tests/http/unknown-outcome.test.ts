/**
 * What a failed write says about its own outcome, against a real HTTP server
 * that can cut a body short, stall it, drop the connection before or after it
 * commits, and answer a retry differently from the first attempt.
 *
 * The rule under test: once a write may have left the machine its outcome is
 * unknown (`err.outcomeUnknown`) until the API refuses the FIRST attempt with
 * its own code, and the error always names the key to repeat it with
 * (`err.idempotencyKey`). See `src/internal/request-outcome.ts`.
 */

import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

import { afterEach, describe, expect, it } from 'vitest';

import { KashError } from '../../src/errors.js';
import { KashClient } from '../../src/index.js';

const ADDRESS = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const SIGNUP_ID = '3f2b8c1e-5d4a-4f6b-9c8d-7e6f5a4b3c2d';
const TRADE_BODY = {
  marketId: '00000000-0000-0000-0000-000000000001',
  outcomeIndex: 0,
  amount: '100',
  side: 'buy',
} as const;
const WITHDRAWAL_BODY = {
  amountAtomic: '5000000',
  destination: { network: 'solana', address: ADDRESS },
};
const META = { requestId: 'req', timestamp: '2026-12-20T10:00:00.000Z' };

/**
 * What the server does with one POST. Every step but `drop-before` and an
 * uncommitted `problem` commits the write first.
 */
type Step =
  | 'ok'
  | 'drop-before'
  | 'drop-after'
  | 'cut'
  | 'stall'
  | 'not-json'
  | 'wrong-shape'
  | { readonly status: number; readonly code?: string; readonly commit?: boolean };

type Post = { readonly key: string; readonly body: Record<string, unknown> };

/**
 * The parts of the API that decide whether a write happens twice. A key's
 * record holds its body and answer once a 2xx was sent (or lost); a non-2xx
 * releases it. A trade is unique by `clientRequestId` for good.
 */
class StubApi {
  readonly posts: Post[] = [];
  /** Rows written, by the id the database keeps unique. */
  readonly written = new Map<string, Record<string, unknown>>();
  private readonly records = new Map<string, string>();
  private server: Server | undefined;

  constructor(private readonly script: Step[]) {}

  async start(): Promise<string> {
    const server = createServer((req, res) => void this.handle(req, res));
    this.server = server;
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('no port');
    return `http://127.0.0.1:${String(address.port)}/v1`;
  }

  async stop(): Promise<void> {
    const server = this.server;
    if (server === undefined) return;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const raw = Buffer.concat(chunks).toString('utf8');
    const key = String(req.headers['idempotency-key'] ?? '');
    const body = JSON.parse(raw) as Record<string, unknown>;
    this.posts.push({ key, body });
    const step = this.script.shift() ?? 'ok';

    if (step === 'drop-before') return void req.socket.destroy();
    if (typeof step === 'object' && step.commit !== true) return problem(res, step);

    const recorded = this.records.get(key);
    if (recorded !== undefined && recorded !== raw) {
      return problem(res, { status: 409, code: 'IDEMPOTENCY_KEY_CONFLICT' });
    }
    const isTrade = req.url?.endsWith('/trades') === true;
    const rowId = isTrade ? String(body['clientRequestId']) : key;
    const existing = this.written.get(rowId);
    const row = existing ?? (isTrade ? trade(rowId, this.written.size) : withdrawal());
    this.written.set(rowId, row);
    if (typeof step === 'object') return problem(res, step);
    this.records.set(key, raw);

    if (step === 'drop-after') return void req.socket.destroy();
    if (step === 'not-json') {
      res.writeHead(200, { 'content-type': 'text/html' });
      return void res.end('<html>gateway</html>');
    }
    const meta = { ...META, idempotent: existing !== undefined };
    const answer =
      step === 'wrong-shape'
        ? '{}'
        : JSON.stringify(
            isTrade ? { trade: row, data: row, _meta: meta } : { data: row, _meta: meta }
          );
    const status = existing === undefined ? (isTrade ? 201 : 202) : 200;
    res.writeHead(status, {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(answer),
    });
    if (step === 'cut' || step === 'stall') {
      res.write(answer.slice(0, 40));
      if (step === 'cut') setTimeout(() => req.socket.destroy(), 10);
      return;
    }
    res.end(answer);
  }
}

function problem(res: ServerResponse, step: { status: number; code?: string }): void {
  res.writeHead(step.status, { 'content-type': 'application/problem+json' });
  res.end(JSON.stringify({ status: step.status, detail: 'Refused (test).', code: step.code }));
}

function trade(clientRequestId: string, n: number): Record<string, unknown> {
  return {
    ...TRADE_BODY,
    id: `00000000-0000-0000-0000-0000000000${String(10 + n)}`,
    status: 'pending',
    correlationId: '00000000-0000-0000-0000-000000000099',
    clientRequestId,
    txHash: null,
    tokensOut: null,
    errorCode: null,
    errorMessage: null,
    webhookDelivery: null,
    metadata: {},
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
  };
}

function withdrawal(): Record<string, unknown> {
  return {
    withdrawalId: '11111111-2222-4333-8444-000000000001',
    channel: 'user_api',
    apiKeyPrefix: 'kash_test_Ab12',
    amountAtomic: '5000000',
    deliveredAmountAtomic: null,
    minimumDeliveredAtomic: null,
    destination: { network: 'solana', address: ADDRESS },
    route: 'solana_transfer',
    status: 'pending',
    transactionHash: null,
    destinationTransactionHash: null,
    errorCode: null,
    errorMessage: null,
    createdAt: '2026-12-20T10:00:00.000Z',
    completedAt: null,
    failedAt: null,
  };
}

let api: StubApi | undefined;
afterEach(async () => {
  await api?.stop();
  api = undefined;
});

async function serve(script: Step[], maxRetries = 0, timeoutMs = 5_000) {
  api = new StubApi(script);
  const baseUrl = await api.start();
  const kash = new KashClient({
    apiKey: 'kash_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    baseUrl,
    maxRetries,
    retryBaseDelayMs: 1,
    timeoutMs,
  });
  return { api, kash };
}

async function failure(call: Promise<unknown>): Promise<KashError> {
  const err = await call.then(
    () => undefined,
    (cause: unknown) => cause
  );
  if (!KashError.isKashError(err)) throw new Error(`expected a KashError, got ${String(err)}`);
  return err;
}

const LOST: ReadonlyArray<readonly [string, Step]> = [
  ['the connection drops before the API commits', 'drop-before'],
  ['the connection drops after the API commits', 'drop-after'],
  ['the body is cut short', 'cut'],
  ['a success is not JSON', 'not-json'],
  ['a success has the wrong shape', 'wrong-shape'],
  [
    'the API answers 503 after it commits',
    { status: 503, code: 'DEPENDENCY_UNAVAILABLE', commit: true },
  ],
  ['a proxy answers 502', { status: 502, commit: true }],
  ['a proxy answers 403 with no API code', { status: 403, commit: true }],
  ['a proxy answers 408', { status: 408, code: 'REQUEST_TIMEOUT', commit: true }],
  [
    'an earlier request with the key still runs',
    { status: 409, code: 'IDEMPOTENCY_REQUEST_IN_PROGRESS', commit: true },
  ],
];

describe('a write whose answer does not settle it', () => {
  it.each(LOST)('withdrawals.create, %s: unknown, and names its key', async (_name, step) => {
    const { api: stub, kash } = await serve([step]);
    const err = await failure(kash.withdrawals.create(WITHDRAWAL_BODY));
    expect(err.outcomeUnknown).toBe(true);
    expect(err.idempotencyKey).toBe(stub.posts[0]?.key);
    expect(err.toJSON()).toMatchObject({
      outcomeUnknown: true,
      idempotencyKey: stub.posts[0]?.key,
    });
  });

  it.each(LOST)(
    'trades.create, %s: unknown, and a repeat places one trade',
    async (_name, step) => {
      const { api: stub, kash } = await serve([step]);
      const err = await failure(kash.trades.create({ ...TRADE_BODY }));
      expect(err.outcomeUnknown).toBe(true);
      const key = err.idempotencyKey;
      expect(key).toBe(stub.posts[0]?.key);
      // Another process knows the key and the body it meant to send, no more.
      const placed = await kash.trades.create({ ...TRADE_BODY }, { idempotencyKey: String(key) });
      expect(stub.written.size).toBe(1);
      expect(placed.clientRequestId).toBe(stub.posts[0]?.body['clientRequestId']);
    }
  );

  it('an answer that starts and then stalls times out, unknown', async () => {
    const { kash } = await serve(['stall'], 0, 150);
    const err = await failure(kash.withdrawals.create(WITHDRAWAL_BODY));
    expect(err.code).toBe('SDK_TIMEOUT');
    expect(err.outcomeUnknown).toBe(true);
  });

  it('a caller abort while the answer arrives is unknown', async () => {
    const { kash } = await serve(['stall']);
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 60);
    const err = await failure(
      kash.withdrawals.create(WITHDRAWAL_BODY, { signal: controller.signal })
    );
    expect(err.code).toBe('SDK_ABORTED');
    expect(err.outcomeUnknown).toBe(true);
    expect(err.idempotencyKey).toBeTypeOf('string');
  });

  it('a body cut short is retried with the same key, and answers the write it made', async () => {
    const { api: stub, kash } = await serve(['cut', 'ok'], 1);
    const result = await kash.withdrawals.create(WITHDRAWAL_BODY);
    expect(result.outcome).toBe('existing');
    expect(stub.written.size).toBe(1);
  });

  it.each([401, 403, 404, 422, 429])(
    'a %i that answers a retry does not settle the lost first attempt',
    async (status) => {
      const { kash } = await serve(['drop-after', { status, code: 'SOME_REFUSAL' }], 1);
      const err = await failure(kash.withdrawals.create(WITHDRAWAL_BODY));
      expect(err.statusCode).toBe(status);
      expect(err.outcomeUnknown).toBe(true);
    }
  );

  it('redemptions, confirmations and account keys carry it too', async () => {
    const { api: stub, kash } = await serve(['drop-after', 'drop-after', 'drop-after']);
    const failures = [
      await failure(kash.redemptions.create({ marketId: TRADE_BODY.marketId, outcomeIndex: 0 })),
      await failure(kash.trades.confirm(TRADE_BODY.marketId, { token: 'a'.repeat(43) })),
      await failure(
        kash.accounts.issueKey(SIGNUP_ID, { accountSecret: 'a'.repeat(43), name: 'k' })
      ),
    ];
    expect(failures.map((err) => err.outcomeUnknown)).toEqual([true, true, true]);
    expect(failures.map((err) => err.idempotencyKey)).toEqual(stub.posts.map((post) => post.key));
  });

  it('a key issue whose lost first request is followed by a refusal stays unknown', async () => {
    const { kash } = await serve(
      ['drop-after', { status: 429, code: 'RATE_LIMIT_EXCEEDED' }, { status: 403, code: 'X' }],
      1
    );
    // The transport's own retry meets the 429; the wait then asks again and is refused.
    const err = await failure(
      kash.accounts.issueKey(
        SIGNUP_ID,
        { accountSecret: 'a'.repeat(43), name: 'k' },
        { pollIntervalMs: 1 }
      )
    );
    expect(err.statusCode).toBe(403);
    expect(err.outcomeUnknown).toBe(true);
  });
});

describe('a write the API settled, or that was never sent', () => {
  it.each([
    [400, 'VALIDATION_FAILED'],
    [403, 'LOCATION_REFUSED'],
    [404, 'RESOURCE_NOT_FOUND'],
    [409, 'INSUFFICIENT_BALANCE'],
    [429, 'RATE_LIMIT_EXCEEDED'],
    [503, 'ROUTE_DISABLED'],
    [503, 'API_TRADE_PROCESSING_HALTED'],
    [503, 'TRADE_ADMISSION_BUSY'],
  ])('%i %s on the first attempt: known, with the key', async (status, code) => {
    const { api: stub, kash } = await serve([{ status, code }]);
    const err = await failure(kash.withdrawals.create(WITHDRAWAL_BODY));
    expect(err.outcomeUnknown).toBe(false);
    expect(err.idempotencyKey).toBe(stub.posts[0]?.key);
  });

  it('every attempt refused: known', async () => {
    const refusal = { status: 429, code: 'RATE_LIMIT_EXCEEDED' };
    const { api: stub, kash } = await serve([refusal, refusal], 1);
    const err = await failure(kash.withdrawals.create(WITHDRAWAL_BODY));
    expect(stub.posts).toHaveLength(2);
    expect(err.outcomeUnknown).toBe(false);
  });

  it('a call aborted before it is sent, and one the SDK refuses: known', async () => {
    const { api: stub, kash } = await serve([]);
    const aborted = await failure(
      kash.withdrawals.create(WITHDRAWAL_BODY, { signal: AbortSignal.abort() })
    );
    const refused = await failure(
      kash.withdrawals.create(WITHDRAWAL_BODY, { idempotencyKey: 'not a key' })
    );
    expect(stub.posts).toHaveLength(0);
    expect([aborted.outcomeUnknown, refused.outcomeUnknown]).toEqual([false, false]);
  });

  it('a host that refuses the connection: known', async () => {
    const { api: stub, kash } = await serve([]);
    await stub.stop();
    const err = await failure(kash.withdrawals.create(WITHDRAWAL_BODY));
    expect(err.code).toBe('SDK_NETWORK');
    expect(err.outcomeUnknown).toBe(false);
    expect(err.idempotencyKey).toBeTypeOf('string');
  });

  it('a failed read is never an unknown outcome', async () => {
    const { kash } = await serve([]);
    await api?.stop();
    const err = await failure(kash.withdrawals.list());
    expect(err.outcomeUnknown).toBe(false);
    expect(err.idempotencyKey).toBeUndefined();
  });
});

describe('a trade repeated by its key alone', () => {
  it("sends the caller's key as the clientRequestId, and never over the caller's own id", async () => {
    const { api: stub, kash } = await serve([]);
    await kash.trades.create({ ...TRADE_BODY }, { idempotencyKey: 'order-1' });
    await kash.trades.create(
      { ...TRADE_BODY, clientRequestId: 'mine' },
      { idempotencyKey: 'order-2' }
    );
    expect(stub.posts.map((post) => post.body['clientRequestId'])).toEqual(['order-1', 'mine']);
  });

  it('sends a digest of a key longer than an id may be, the same every time', async () => {
    const key = 'k'.repeat(129);
    const { api: stub, kash } = await serve([]);
    await kash.trades.create({ ...TRADE_BODY }, { idempotencyKey: key });
    const digest = createHash('sha256').update(key).digest('hex');
    expect(stub.posts[0]?.body['clientRequestId']).toBe(`sha256-${digest}`);
  });

  it('a released key does not place a second trade', async () => {
    // The 503 releases the key's record, so only the id stands in the way.
    const { api: stub, kash } = await serve([
      { status: 503, code: 'DEPENDENCY_UNAVAILABLE', commit: true },
    ]);
    await failure(kash.trades.create({ ...TRADE_BODY }, { idempotencyKey: 'order-3' }));
    const again = await kash.trades.create({ ...TRADE_BODY }, { idempotencyKey: 'order-3' });
    expect(again.idempotent).toBe(true);
    expect(stub.written.size).toBe(1);
  });
});
