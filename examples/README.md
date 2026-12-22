# `@kashdao/sdk` examples

Runnable examples covering the most common SDK use cases. Each is a single
file you can drop into your own project; those that trade also use
[`saved-id.ts`](./saved-id.ts), which keeps one id per order so that running
the example again repeats the order instead of placing another.

| Example                                                    | What it shows                                               |
| ---------------------------------------------------------- | ----------------------------------------------------------- |
| [`01-basic-trade.ts`](./01-basic-trade.ts)                 | Place a trade, wait for completion, log its chain           |
| [`02-pagination.ts`](./02-pagination.ts)                   | Two ways to consume `kash.markets.list()` (page vs walk)    |
| [`03-error-handling.ts`](./03-error-handling.ts)           | Branching on `KashError` subclasses                         |
| [`04-webhooks.ts`](./04-webhooks.ts)                       | Verify a webhook signature in an Express handler            |
| [`05-observability.ts`](./05-observability.ts)             | Wire the lifecycle hooks to a logger                        |
| [`06-high-value-trade.ts`](./06-high-value-trade.ts)       | Confirm a trade that hits the high-value gate               |
| [`07-quotes.ts`](./07-quotes.ts)                           | On-chain price quotes (buy/sell) for slippage previews      |
| [`08-redeem.ts`](./08-redeem.ts)                           | Redeem every settled position once markets resolve          |
| [`09-market-conversation.ts`](./09-market-conversation.ts) | Draft a market with the market creation assistant (preview) |
| [`10-market-request.ts`](./10-market-request.ts)           | Quote, submit and follow a drafted market (preview)         |

> **Direct (self-orchestrated) mode** lives in [`@kashdao/protocol-sdk`](https://www.npmjs.com/package/@kashdao/protocol-sdk),
> a separate package — see its README for examples that drop the Kash backend and sign on the consumer's own infra. Both packages are non-custodial: Kash never holds custody of user funds. On the API path, Kash submits the transactions you request from your wallet using a scoped, revocable permission you grant when you create an API key; with `@kashdao/protocol-sdk` you sign every transaction yourself.

## Framework starters

Self-contained, runnable projects wiring the SDK into a specific
framework or runtime — see [`starters/`](./starters):

| Starter                                                       | Framework                                                  |
| ------------------------------------------------------------- | ---------------------------------------------------------- |
| [`starters/nextjs-app-router/`](./starters/nextjs-app-router) | Next.js 15 App Router (server components + server actions) |
| [`starters/express/`](./starters/express)                     | Node + Express (backend service / proxy)                   |
| [`starters/cloudflare-worker/`](./starters/cloudflare-worker) | Cloudflare Workers (edge)                                  |

## Running

```sh
pnpm install
KASH_API_KEY=kash_test_… node --experimental-strip-types examples/01-basic-trade.ts
```

Node 22's `--experimental-strip-types` flag runs TypeScript files directly,
or use `tsx`, `ts-node`, or compile first — whatever fits your workflow.
