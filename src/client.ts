/**
 * `KashClient` — the entry point. Constructing it with a config
 * validates everything via Zod up front (so misconfiguration fails
 * loudly) and then exposes resource-oriented sub-clients.
 *
 * Usage:
 *
 * ```ts
 * import { KashClient } from '@kashdao/sdk';
 *
 * // Explicit:
 * const kash = new KashClient({ apiKey: process.env.KASH_API_KEY });
 *
 * // Or auto-discovery (reads KASH_API_KEY + KASH_BASE_URL from env):
 * const kash = new KashClient();
 * ```
 *
 * Construction failures throw {@link KashConfigurationError} (NOT
 * the underlying `ZodError`) so consumers can branch consistently
 * on `KashError`.
 */

import { z } from 'zod';

import { AccountClient } from './clients/account.js';
import { AccountsClient } from './clients/accounts.js';
import { ApiKeysClient } from './clients/api-keys.js';
import { BalanceClient } from './clients/balance.js';
import { DepositsClient } from './clients/deposits.js';
import { MarketConversationsClient } from './clients/market-conversations.js';
import { MarketRequestsClient } from './clients/market-requests.js';
import { MarketsClient } from './clients/markets.js';
import { PartnerAccountsClient } from './clients/partner-accounts.js';
import { PortfolioClient } from './clients/portfolio.js';
import { QuotesClient } from './clients/quotes.js';
import { RedemptionsClient } from './clients/redemptions.js';
import { SocialClient } from './clients/social.js';
import { TracesClient } from './clients/traces.js';
import { TradesClient } from './clients/trades.js';
import { WebhooksClient } from './clients/webhooks.js';
import { WithdrawalsClient } from './clients/withdrawals.js';
import { KashConfigurationError } from './errors.js';
import {
  inferBaseUrlFromApiKey,
  kashClientConfigSchema,
  type BaseUrlSource,
  type KashClientConfig,
  type KashClientConfigInput,
} from './internal/config.js';
import { KashHttpClient } from './internal/http.js';
import { pathSegment } from './internal/zod-issues.js';
import { openEnum } from './schemas/_open-enum.js';

/**
 * The `baseUrl` source a config built by {@link KashClient.withConfig} keeps.
 * Keyed by that config object, so it is invisible to every other caller.
 */
const INHERITED_BASE_URL_SOURCE = new WeakMap<KashClientConfigInput, BaseUrlSource>();

/**
 * How a client reaches the API: its transport, and how `baseUrl` was chosen,
 * which {@link KashClient.withConfig} carries over unless it sets `baseUrl`.
 */
type Connection = { readonly http: KashHttpClient; readonly baseUrlSource: BaseUrlSource };

/** Each client's connection, by the frozen config it exposes: private, and not a member. */
const CONNECTIONS = new WeakMap<Readonly<KashClientConfig>, Connection>();

function connectionOf(client: KashClient): Connection {
  const connection = CONNECTIONS.get(client.config);
  if (connection === undefined) {
    throw new KashConfigurationError('This config object does not belong to a KashClient.', {
      code: 'SDK_CONFIGURATION_INVALID',
      issues: [],
    });
  }
  return connection;
}

const healthCheckResponseSchema = z.object({
  // Open: a new status must not turn a healthy answer into `ok: false`.
  status: openEnum(['ok', 'degraded', 'down']).optional(),
  service: z.string().optional(),
  version: z.string().optional(),
});

export type HealthCheckResult = {
  /** True when the server returned 2xx within the timeout. */
  readonly ok: boolean;
  /** Wall-clock latency in milliseconds, including DNS + TLS + body. */
  readonly latencyMs: number;
  /** Server-reported status string when present. */
  readonly status?: string;
  /** Server-reported version, when present. Useful for support tickets. */
  readonly version?: string;
  /** `X-Request-ID` from the server (echo this when filing bugs). */
  readonly requestId?: string;
};

export class KashClient {
  readonly markets: MarketsClient;
  readonly trades: TradesClient;
  readonly redemptions: RedemptionsClient;
  readonly traces: TracesClient;
  readonly quotes: QuotesClient;
  readonly portfolio: PortfolioClient;
  readonly webhooks: WebhooksClient;
  readonly account: AccountClient;
  /** What a key may do to itself: `revokeSelf()`. */
  readonly apiKeys: ApiKeysClient;
  /**
   * Agent accounts, with no API key: sign up, then issue, recover and revoke
   * the account's keys with its account secret.
   */
  readonly accounts: AccountsClient;
  /** The acting account's USDC: `GET /v1/balance`. */
  readonly balance: BalanceClient;
  /**
   * User keys: the account's withdrawals. Quote and request one with
   * `withdrawals:write`; list, read and wait for them with `portfolio:read`.
   */
  readonly withdrawals: WithdrawalsClient;
  /** User keys: the account's direct USDC deposits on Solana, detected when it asks. */
  readonly deposits: DepositsClient;
  /** Partner keys only: the accounts you hold for your users, and their withdrawals. */
  readonly partnerAccounts: PartnerAccountsClient;
  /**
   * Preview: the market creation API's conversations (`markets:write`).
   * Answers `503 ROUTE_DISABLED` until the market creation API launches.
   */
  readonly marketConversations: MarketConversationsClient;
  /**
   * Preview: the market creation API's market requests (`markets:write`):
   * quote, submit, follow and withdraw what a conversation drafted. Answers
   * `503 ROUTE_DISABLED` until the market creation API launches.
   */
  readonly marketRequests: MarketRequestsClient;
  /** User keys: the agent social API, one field per area. */
  readonly social: SocialClient;

  /**
   * The validated, normalised config — exposed read-only for
   * diagnostics. Frozen at construction so accidental mutation
   * (`kash.config.timeoutMs = 0`) throws in strict mode rather than
   * silently changing future requests.
   */
  readonly config: Readonly<KashClientConfig>;

  constructor(config: KashClientConfigInput = {}) {
    const { merged, baseUrlSource } = applyEnvDefaults(config);
    const parsed = kashClientConfigSchema.safeParse(merged);
    if (!parsed.success) {
      throw configurationErrorFromZod(parsed.error);
    }
    this.config = Object.freeze({ ...parsed.data });
    const http = new KashHttpClient(parsed.data);
    const connection: Connection = {
      http,
      baseUrlSource: INHERITED_BASE_URL_SOURCE.get(config) ?? baseUrlSource,
    };
    CONNECTIONS.set(this.config, connection);
    this.markets = new MarketsClient(http);
    this.trades = new TradesClient(http);
    this.redemptions = new RedemptionsClient(http);
    this.traces = new TracesClient(http);
    this.quotes = new QuotesClient(http);
    this.portfolio = new PortfolioClient(http);
    this.webhooks = new WebhooksClient(http);
    this.account = new AccountClient(http);
    this.apiKeys = new ApiKeysClient(http);
    this.accounts = new AccountsClient(http, {
      hasApiKey: parsed.data.apiKey !== undefined,
      baseUrlSource: connection.baseUrlSource,
    });
    this.balance = new BalanceClient(http);
    this.withdrawals = new WithdrawalsClient(http);
    this.deposits = new DepositsClient(http, this.balance);
    this.partnerAccounts = new PartnerAccountsClient(http);
    this.marketConversations = new MarketConversationsClient(http);
    this.marketRequests = new MarketRequestsClient(http);
    this.social = new SocialClient(http);
  }

  /**
   * Return a NEW client with the given fields overridden. The original
   * client is untouched. Useful for per-tenant overrides (different
   * API key per request scope), per-environment selection, or
   * temporarily overriding timeouts:
   *
   * @example
   * ```ts
   * const tenantA = kash.withConfig({ apiKey: tenantAKey });
   * const slow = kash.withConfig({ timeoutMs: 120_000 });
   * ```
   *
   * Validation runs again — invalid overrides throw
   * {@link KashConfigurationError}.
   */
  withConfig(overrides: Partial<KashClientConfigInput>): KashClient {
    const next: KashClientConfigInput = { ...this.config, ...overrides };
    // The copied config always holds a baseUrl, which would read as
    // explicit: keep the original's source unless the override sets one.
    INHERITED_BASE_URL_SOURCE.set(
      next,
      overrides.baseUrl === undefined ? connectionOf(this).baseUrlSource : 'explicit'
    );
    return new KashClient(next);
  }

  /**
   * Verify connectivity + key validity. Calls `GET /v1/health` with a
   * tight timeout and returns a structured result. Handy as the first
   * thing to run when debugging an integration:
   *
   * @example
   * ```ts
   * const health = await kash.healthCheck();
   * if (!health.ok) console.error('Cannot reach Kash:', health);
   * else console.log(`Kash ${health.version} OK in ${health.latencyMs}ms`);
   * ```
   *
   * Failures DO NOT throw — the result always has `ok: boolean` so
   * the caller can branch without try/catch. (The exception: caller
   * aborts via `signal` propagate as `KashAbortedError` like every
   * other SDK method.)
   */
  async healthCheck(
    opts: { readonly signal?: AbortSignal; readonly timeoutMs?: number } = {}
  ): Promise<HealthCheckResult> {
    const startedAt = Date.now();
    try {
      const result = await connectionOf(this).http.request({
        path: '/health',
        method: 'GET',
        schema: healthCheckResponseSchema,
        timeoutMs: opts.timeoutMs ?? 5_000,
        // Health check shouldn't retry — fail fast so the caller
        // hears about issues quickly.
        maxRetries: 0,
        ...(opts.signal === undefined ? {} : { signal: opts.signal }),
      });
      const out: HealthCheckResult = {
        ok: true,
        latencyMs: Date.now() - startedAt,
      };
      if (result.status !== undefined) (out as { status?: string }).status = result.status;
      if (result.version !== undefined) (out as { version?: string }).version = result.version;
      return out;
    } catch (err) {
      // Non-throwing surface — the failure mode is data, not exception.
      // Caller-driven aborts still propagate (they signal "stop now").
      if (err instanceof Error && err.name === 'KashAbortedError') throw err;
      const out: HealthCheckResult = {
        ok: false,
        latencyMs: Date.now() - startedAt,
      };
      // Best-effort: pull the request id off the error if it came from
      // the HTTP layer.
      const maybeKashError = err as { requestId?: string };
      if (maybeKashError.requestId)
        (out as { requestId?: string }).requestId = maybeKashError.requestId;
      return out;
    }
  }
}

/**
 * Map a Zod issue list to a {@link KashConfigurationError}. Picks the
 * first issue for the human-facing message but exposes all of them
 * via `.issues` so structured loggers can render the full list.
 */
function configurationErrorFromZod(error: z.ZodError): KashConfigurationError {
  const issues = error.issues.map((i) => ({
    path: i.path.map(pathSegment),
    message: i.message,
  }));
  const first = issues[0];
  const summary = first
    ? `Invalid KashClient configuration — ${pathToString(first.path)}: ${first.message}`
    : 'Invalid KashClient configuration.';
  return new KashConfigurationError(summary, {
    code: 'SDK_CONFIGURATION_INVALID',
    issues,
  });
}

function pathToString(path: ReadonlyArray<string | number>): string {
  return path.length > 0 ? path.join('.') : '(root)';
}

/**
 * Layer environment-variable defaults under the explicit config. The
 * caller's input always wins; we only fill in fields they didn't pass.
 *
 * Recognised env vars (Stripe-style — explicit > env > schema default):
 *
 *   - `KASH_API_KEY`   → `apiKey`
 *   - `KASH_BASE_URL`  → `baseUrl`   (e.g. `https://api-staging.kash.bot/v1`)
 *
 * Browsers, edge runtimes, or any host without a `process.env` go
 * through this function unchanged — `getEnv` returns undefined and
 * the caller's explicit values stay authoritative.
 */
function applyEnvDefaults(input: KashClientConfigInput): {
  readonly merged: KashClientConfigInput;
  readonly baseUrlSource: BaseUrlSource;
} {
  const out: Record<string, unknown> = { ...input };
  if (out['apiKey'] === undefined) {
    const fromEnv = getEnv('KASH_API_KEY');
    if (fromEnv) out['apiKey'] = fromEnv;
  }
  // Resolution order for `baseUrl`:
  //   1. explicit config value (consumer code)         — already in `out`
  //   2. `KASH_BASE_URL` environment variable          — set here
  //   3. inferred from `apiKey` prefix (test → staging) — set here
  //   4. schema default (production)                   — applied by Zod
  //
  // The auto-route in step 3 is the DX win: a consumer with
  // `KASH_API_KEY=kash_test_…` set hits staging without remembering
  // to also set `KASH_BASE_URL`. Explicit config (step 1) and
  // explicit env (step 2) always win. Which step chose it is returned:
  // sign-up refuses the production default when there is no key.
  let baseUrlSource: BaseUrlSource = 'explicit';
  if (out['baseUrl'] === undefined) {
    const fromEnv = getEnv('KASH_BASE_URL');
    const inferred = inferBaseUrlFromApiKey(out['apiKey'] as string | undefined);
    if (fromEnv) {
      out['baseUrl'] = fromEnv;
      baseUrlSource = 'env';
    } else if (inferred) {
      out['baseUrl'] = inferred;
      baseUrlSource = 'inferred';
    } else {
      baseUrlSource = 'default';
    }
  }
  return { merged: out as KashClientConfigInput, baseUrlSource };
}

function getEnv(name: string): string | undefined {
  // Type-erased lookup so this file compiles cleanly without
  // `@types/node` and works in browsers / Deno / Bun (where `process`
  // may be missing or partially shimmed).
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  const value = proc?.env?.[name];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
