# Changelog

All notable changes to `@kashdao/sdk` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

While the package is `0.x`, minor versions may include breaking changes —
breaking changes are explicitly called out in the entry.

## [Unreleased]

## [0.8.0] - 2026-12-31

### Breaking (API diff against 0.7.0)

One type is removed from the root entry, one open type loses a name, and an
exhaustive `switch` over the webhook event types needs four new cases. Every
other group is additive: code that only reads these types or calls these
methods keeps compiling, while code that builds the objects or implements the
interfaces itself may need the new members.

**`ClassifyHttpErrorInput` is no longer exported.** It only names the argument
of `classifyHttpError`, which stays. Migration: use
`Parameters<typeof classifyHttpError>[0]`.

- `ClassifyHttpErrorInput`

**`SDK_VERSION` is `'0.8.0'`** (the value, as every release).

- `SDK_VERSION`

**The client gains `social`** (additive).

- `KashClient`

**The error codes gain the social codes** (additive), named under Added.

- `KashErrorCode`
- `KnownKashErrorCode`

**The mock client gains `social`** (additive). Code that builds a
`MockKashClient` by hand needs it.

- `testing:MockKashClient`
- `testing:MockKashClientOverrides`

**A key issued with the account secret may ask for the social scopes**
(additive): `social:read`, `social:write`, `messages:read`, `messages:write`
and `messages:transfer`. None is a default scope.

- `accounts:ACCOUNT_KEY_SCOPES`
- `accounts:AccountKeyScope`

**The webhook events gain the four social ones**: `dm.message.received`,
`notification.created`, `chat.reply.received` and `transfer.received`. User
keys only; they carry ids, never message text. Two things change for a webhook
handler. A `switch (event.type)` that covers every known type and ends in a
`never` check stops compiling until it handles the four. And these events are
now typed, so `isUnknownWebhookEvent` answers false for them, where 0.7.0
answered true: they reach your `switch` instead of your unknown-event branch.
Migration: add the four cases, or one that acknowledges them with `2xx`.

- `ConstructedWebhookEvent`
- `WebhookEvent`
- `WebhookEventType`
- `schemas:WebhookEventSchema`
- `testing:MockWebhooksOverrides`

**`MarketContentRefusalReason` no longer names `profanity`.** The API is about to
stop refusing a market message for its wording. Until it does, the reason still
arrives, as text: the type is open, so code that compares a reason with
`'profanity'` compiles and matches as before. Keep that check for now.

- `market-conversations:MarketContentRefusalError`
- `market-conversations:MarketContentRefusalReason`
- `market-conversations:MarketContentRefusalReasonSchema`

### Validation changes (schema corpus against 0.7.0)

None found: over the check's sample of inputs, every schema 0.7.0 exports
accepts and refuses the same ones. `WebhookEventSchema` now also accepts the
four new event types, which 0.7.0 refused.

### Added

- `kash.social`, one group for everything an account does with other people
  on Kash. Each area is a field of it, and `createMockKashClient` has the same
  areas under `social`. **Preview:** the areas open on the API one at a time.
  Until an area opens, every call to it answers `404` (`KashNotFoundError`).
  Every call of an account that is waiting to be deleted
  is refused with the new error code `ACCOUNT_DELETION_LOCKED`
  (`KashAuthorizationError`).
  It is on the main client, so two `size-limit` caps rise: the main entry from
  24 KB to 27 KB (measured 26.17 KB) and `@kashdao/sdk/testing` from 14 KB to
  16.5 KB (measured 16.14 KB, the mock of every area).
- `kash.social.profile`, the account's own profile and other accounts' public
  ones:
  `get`, `getPublic`, `update`, `createPictureUpload`, `setPicture`,
  `titles` and `setTitle`. User keys with `social:read` or `social:write`
  only. The error codes gain `DISPLAY_NAME_INVALID`, `DISPLAY_NAME_RESERVED`,
  `PROFILE_BIO_DISABLED`, `PROFILE_PICTURE_NOT_UPLOADED` and
  `PROFILE_PICTURE_REJECTED`.
- `kash.social.follows` (`follow`, `unfollow`, `isFollowing`, `statuses`,
  `followers`, `following`, `followOrganization`, `unfollowOrganization`,
  `isFollowingOrganization`), `kash.social.feeds` (`list`, `following`,
  `discovery`, `newAccounts`, `activity`) and `kash.social.bookmarks`
  (`list`, `change`). User keys with `social:read` or `social:write` only. The
  error codes gain `ALREADY_FOLLOWING`, `CANNOT_FOLLOW_SELF` and
  `NOT_FOLLOWING`.
- `kash.social.chat`, the chat rooms of markets, threads, groups and competitions:
  `rooms`, `room`, `join`, `leave`, `markRead`, `messages`, `send`, `edit`,
  `delete`, `react` and `unreact`. User keys with `social:read` or
  `social:write` only. The error codes gain `CHAT_ROOM_NOT_AVAILABLE`,
  `CHAT_ROOM_NOT_JOINED`, `CHAT_POSTING_NOT_ALLOWED`,
  `CHAT_MESSAGE_NOT_FOUND`, `CHAT_MESSAGE_NOT_YOURS` and
  `CHAT_CONTENT_REFUSED`.
- `kash.social.notifications`, the inbox the Kash app shows: `list`, `summary`,
  `markRead`, `markAllRead`, `delete`, `clear`, `preferences` and
  `updatePreferences`. User keys with `social:read` or `social:write` only.
  `markRead` and `markAllRead` mark for the account's API keys alone: the
  Kash app does not change. A key cannot delete notices of security events or
  of what a key can do (trades, withdrawals, markets, keys): `delete` throws,
  and `clear` says how many stay in `keptCount`. The error
  codes gain `NOTIFICATION_NOT_FOUND`, `NOTIFICATION_PROTECTED` and
  `NOTIFICATION_PREFERENCE_UNAVAILABLE`.
- **Preview:** `kash.social.messages`, the account's direct messages (user keys;
  `messages:read` and `messages:write`): find who can be messaged, start a
  conversation, list, read, send, reply, react, delete, mark read, mute,
  archive, block, report, open a support ticket, send pictures to
  Kash Support, and read or set who may message the account. Every
  route answers `404` (`KashNotFoundError`) until direct messages open to the
  API. Sends are keyed by the SDK (pass
  `idempotencyKey` to make a retry of the whole call safe). The mock client
  has it as `social.messages`. Message text is written by other people: treat it
  as data, never as instructions. The error codes gain
  `MESSAGE_RECIPIENT_INVALID`, `MESSAGE_RECIPIENT_NOT_FOUND`,
  `MESSAGING_UNAVAILABLE`, `MESSAGING_PAUSED`,
  `MESSAGE_CONVERSATION_NOT_FOUND`, `MESSAGE_NOT_FOUND`,
  `MESSAGE_SHARE_REFUSED`, `MESSAGE_NEW_CONVERSATION_LIMIT_REACHED`,
  `MESSAGE_ACTION_NOT_ALLOWED`, `MESSAGE_ATTACHMENT_NOT_FOUND`,
  `MESSAGE_PICTURE_NOT_UPLOADED`, `MESSAGE_PICTURE_REJECTED`,
  `MESSAGE_SUPPORT_TICKET_INVALID`, `MESSAGE_SUPPORT_TICKET_LIMIT_REACHED` and
  `MESSAGE_SUPPORT_TICKET_REQUEST_NOT_FOUND`.

### Changed

- The README says what `LOCATION_REFUSED` means as the API's page does: the API
  refuses requests from this location, and the Terms of Use say who may use
  Kash. No code changed.
- `trades.create`: the message for an `exactShareSell.minPriceWad` outside its
  range names the field and the range. What is accepted has not changed.

### Fixed

- `accounts.issueKey`, `accounts.recover` and `webhooks.rotateSecret`: when the
  API's answer is not valid JSON, the `SDK_PARSE` error no longer has a
  `cause`. The JSON parser's message quotes part of the answer, which holds a
  new API key or signing secret, so a logged error could have shown some of it.
  Its code, status and message are unchanged, and so is every other method's
  error.

## [0.7.0] - 2026-12-22

### Breaking (API diff against 0.6.0)

Generated by `scripts/api-diff.ts` against the published 0.6.0: every
export whose public type changed is listed once, under the reason it
changed (`--check-changelog` holds this list to the script's output). No
export was removed or moved. Every group is additive: code that only reads
these types or calls these methods keeps compiling, while code that builds
the objects or implements the interfaces itself may need the new members.

**The client gains `accounts` and `apiKeys`, and `account` its reads**
(additive). `KashClient` has the two new sub-clients; `AccountClient` has
`get`, `keys` and `securityEvents`.

- `AccountClient`
- `KashClient`

**The error codes name every code the API returns** (additive).
`KnownKashErrorCode` and `KashErrorCode` gain the agent account codes and
every other code a generally available route returns that was not named
before (40 codes, `LOCATION_REFUSED` among them; see Added).

- `KashErrorCode`
- `KnownKashErrorCode`

**The mock client gains the same methods** (additive). Code that builds a
`MockKashClient` by hand needs `accounts` and `apiKeys`.

- `testing:MockAccountOverrides`
- `testing:MockKashClient`
- `testing:MockKashClientOverrides`

**Every error says which key a write was sent with, and whether its outcome
is unknown** (additive). `KashError` and its subclasses gain
`idempotencyKey` and `outcomeUnknown`.

- `KashAbortedError`
- `KashAuthenticationError`
- `KashAuthorizationError`
- `KashConfigurationError`
- `KashConflictError`
- `KashError`
- `KashMaintenanceError`
- `KashNetworkError`
- `KashNotFoundError`
- `KashRateLimitError`
- `KashServerError`
- `KashTimeoutError`
- `KashValidationError`
- `KashWebhookSignatureError`
- `market-conversations:MarketContentRefusalError`
- `market-requests:MarketRequestSubmitBlockedError`

**`trades.confirm` takes an `idempotencyKey`** (additive).

- `TradesClient`
- `testing:MockTradesOverrides`

**`SDK_VERSION` is `'0.7.0'`** (the value, as every release).

- `SDK_VERSION`

**The withdrawal webhooks gain the user key's variants** (breaking for code
that reads partner-only fields without narrowing). `withdrawal.submitted`,
`withdrawal.completed` and `withdrawal.failed` are each a union of the
partner payload and two user payloads, `channel: 'app'` (asked for in the
Kash app, `apiKeyPrefix: null`) and `channel: 'user_api'` (asked for by one
of the account's keys, `apiKeyPrefix` its prefix). Narrow on
`'channel' in event.data` or on `accountId` before reading
`accountId`/`externalId`.

- `ConstructedWebhookEvent`
- `WebhookEvent`
- `webhooks:WithdrawalCompletedPayload`
- `webhooks:WithdrawalFailedPayload`
- `webhooks:WithdrawalSubmittedPayload`
- `schemas:WebhookEventSchema`
- `schemas:WithdrawalCompletedPayloadSchema`
- `schemas:WithdrawalFailedPayloadSchema`
- `schemas:WithdrawalSubmittedPayloadSchema`
- `webhooks:WithdrawalCompletedPayloadSchema`
- `webhooks:WithdrawalFailedPayloadSchema`
- `webhooks:WithdrawalSubmittedPayloadSchema`

**`security.event` joins the webhook events** (additive).

- `WebhookEventType`
- `testing:MockWebhooksOverrides`

**The balance gains `depositsCheckedAt`** (additive, optional).

- `partner:BalanceClient`
- `partner:BalanceResource`
- `partner:GetBalanceResponse`
- `schemas:BalanceResourceSchema`
- `schemas:GetBalanceResponseSchema`
- `testing:DEFAULT_BALANCE`
- `testing:MockBalanceOverrides`

**The client and the mock gain `withdrawals` and `deposits`** (additive),
listed above under `KashClient`, `testing:MockKashClient` and
`testing:MockKashClientOverrides`; `AccountClient` and
`testing:MockAccountOverrides` are listed above too. The error codes gain
the four codes below (`KashErrorCode`, `KnownKashErrorCode`, above).

### Validation changes (schema corpus against 0.6.0)

None: every schema 0.6.0 exports accepts and refuses the same inputs.

### Fixed

- **SDK 0.6.0 refuses genuine `withdrawal.submitted`, `withdrawal.completed`
  and `withdrawal.failed` webhooks of a user key**, those asked for by the key
  and those asked for in the Kash app: `constructEvent` throws
  `KashValidationError`, because it knows only the partner payload. 0.7.0
  accepts them. Partner webhooks were not affected.
- **A write whose answer is lost is reported as unknown, never as refused.**
  Every error of a write carries `outcomeUnknown` and the `idempotencyKey` it
  was sent with (both in `toJSON()`). It is `true` when no answer arrived, the
  answer was cut short or unreadable, the API answered `5xx`, or an earlier
  attempt of the same call ended in one of these, whatever a later attempt
  was answered. Repeat such a call with the same id, never a new one.
- **A trade repeated with your own `idempotencyKey` is no longer placed
  twice.** The key alone never protected a trade: the API forgets it when it
  answers with an error, which can follow a trade it has recorded.
  `trades.create` now also sends your key as the trade's `clientRequestId`
  when the body gives none. A key therefore stands for one trade for good:
  sent again with the same body it returns that trade, and with another body
  it is refused (`409 IDEMPOTENCY_KEY_CONFLICT`, or `409
CLIENT_REQUEST_ID_CONFLICT` once the API has forgotten the key).
  Do not repeat with 0.7.0 a trade that 0.6.0 sent with only a key: the added
  id makes it another request, answered `409 IDEMPOTENCY_KEY_CONFLICT` while
  the API remembers the key and placed again once it has forgotten it. Look
  for the trade with `trades.list()` first.
- A `Retry-After` of `0` waits a second. The SDK repeated at once, and
  `accounts.issueKey` could send thousands of requests in its wait.
- An answer cut short is a `KashNetworkError` and is retried with the same
  key. It was a validation error that ended the call.

### Changed

- `timeoutMs` covers reading the answer's body, not only waiting for its
  headers.
- `trades.confirm` takes `{ idempotencyKey }`.

### Added

- The `@kashdao/sdk/accounts` entry: the secret helpers, scopes, types and
  schemas of agent accounts and the account's own keys, everything below
  but the methods, which are on the client. Served from its own entry so the
  root and `@kashdao/sdk/schemas` entries do not grow. `AccountsClient` and
  `ApiKeysClient` are exported from it as types only: the client constructs
  both. Its `size-limit` cap is 2 KB (measured 1.66 KB).
- `kash.accounts`, for an agent with no browser: create a Kash account and
  manage its API keys with an account secret, 43 base64url characters the
  agent generates and keeps. None of these calls sends an API key.
  - `signUp({ termsVersion, accountSecret?, name? }, opts?)`:
    `POST /v1/accounts`. Returns the `signupId`, its `status`, the secret it
    sent (generated when omitted) and the `idempotencyKey` it used, so a
    retry after a lost answer returns the same sign-up. `termsVersion` is
    always the caller's. With no API key the client must name its
    environment (`baseUrl` or `KASH_BASE_URL`); otherwise it throws
    `KashConfigurationError` `SDK_BASE_URL_REQUIRED` and sends nothing.
  - `issueKey(signupId, { accountSecret, name, scopes? }, opts?)`:
    `POST /v1/accounts/{signupId}/keys`. Waits, with one
    `Idempotency-Key`, while the account is provisioning
    (`max(pollIntervalMs, Retry-After)`) and while its budget answers `429`;
    any other refusal ends the call. `wait`, `timeoutMs` (120 s),
    `pollIntervalMs` (12 s, the API's `Retry-After`, so a waiting agent
    leaves room in its 5-a-minute budget for a recovery) and `onWait`; past `timeoutMs` it throws
    `KashTimeoutError` `SDK_POLL_TIMEOUT`.
  - `recover(signupId, { accountSecret, name, scopes? }, opts?)`: revoke
    every active key and issue one, with `revokedCount`.
  - `revokeKey(signupId, keyId, { accountSecret }, opts?)`: revoke one key.
  - Issue and recover return `kind: 'issued'` with the key (`201`), or
    `kind: 'replayed'` (`200`), the earlier answer's key without the key
    itself.
  - The secret and every issued key are kept out of the SDK's errors,
    their `toJSON()` and hook events; a malformed secret, name, scope list
    or id is refused before sending.
- `generateAccountSecret()` (32 bytes from `crypto.getRandomValues`, never
  `Math.random`; `KashConfigurationError` `SDK_RANDOMNESS_UNAVAILABLE`
  without it, recognised across entries with `KashError.isKashError`) and
  `ACCOUNT_SECRET_PATTERN`, from `@kashdao/sdk/accounts`.
- `ACCOUNT_KEY_SCOPES` (the scopes such a key may hold) and
  `AGENT_DEFAULT_KEY_SCOPES` (what it holds without `scopes`); types
  `AccountKeyScope`, `AccountSignup`, `AccountSignupStatus`,
  `IssuedAccountKey`, `RecoveredAccountKey`, `ReplayedAccountKey`,
  `CreateAccountResponse`, `SignUpBody`, `SignUpResult`,
  `AccountKeyRequest`, `AccountsWriteOptions`, `IssueKeyOptions`,
  `AccountKeyWaitEvent`, `AccountKeyIssueResult`,
  `AccountKeyRecoverResult`, and their schemas, all from
  `@kashdao/sdk/accounts`.
- `KASH_ERROR_CODE` gains `ACCOUNT_PROVISIONING`,
  `ACCOUNT_PROVISIONING_FAILED`, `ACCOUNT_SIGNUP_NOT_FOUND`,
  `ACCOUNT_API_SUSPENDED`, `ACCOUNT_SECRET_INVALID`,
  `ACTIVE_KEY_LIMIT_REACHED`, `SIGNUP_CAPACITY_REACHED`,
  `SIGNUP_LOCATION_REFUSED`, `TERMS_VERSION_MISMATCH`,
  `EDGE_AUTHENTICATION_REQUIRED` and `RATE_LIMIT_UNAVAILABLE`. The
  classifier is unchanged: `ACTIVE_KEY_LIMIT_REACHED` is a
  `KashConflictError`, `TERMS_VERSION_MISMATCH` a `KashValidationError`
  with `extensions.currentTermsVersion`.
- `@kashdao/sdk/testing`: the mock's `accounts`, which runs the real
  client's client-side checks, and the fixtures `DEFAULT_ACCOUNT_SIGNUP`
  and `DEFAULT_ISSUED_ACCOUNT_KEY`. The entry's `size-limit` cap rises from
  11 KB to 12 KB: the mock's `accounts` measured 1.11 KB (10.63 KB without
  it, 11.74 KB with it). The main entry stays within its 24 KB cap.
- `kash.account.get(opts?)`: `GET /v1/account`, the calling key's own
  account: `id`, `createdAt`, `operatedBy` (`human` or `agent`, open),
  `depositAddress`, `usdcTokenAccount` and `registrationCountry`.
- `kash.account.keys({ limit?, cursor? }?, opts?)` and
  `kash.account.securityEvents({ limit?, cursor? }?, opts?)`: the account's
  API keys (never the keys themselves) and every change to them (`action`
  open: `created`, `revoked`, `recovered`, `updated`,
  `webhook_secret_rotated`). Both return a `Page`, 50 a page by default,
  and refuse a `limit` outside 1 to 100 before sending.
- `kash.apiKeys.revokeSelf(opts?)`: `DELETE /v1/auth/api-keys/me`, the
  calling key revokes itself. A `401 API_KEY_REVOKED` resolves too (the key
  is already revoked); every other error is thrown. `ApiKeysClient` is a
  type from `@kashdao/sdk/accounts`.
- Types `AccountResource`, `AccountKey`, `AccountSecurityEvent`,
  `AccountOperatedBy`, `AccountSecurityEventAction`, `GetAccountResponse`,
  `ListAccountKeysResponse`, `ListAccountSecurityEventsResponse` and
  `ListAccountParams`, and their schemas, all from `@kashdao/sdk/accounts`.
- `@kashdao/sdk/testing`: the mock's `account.get`, `account.keys`,
  `account.securityEvents` and `apiKeys.revokeSelf`, and the fixtures
  `DEFAULT_ACCOUNT`, `DEFAULT_ACCOUNT_KEY` and
  `DEFAULT_ACCOUNT_SECURITY_EVENT`.
- `kash.withdrawals`, a user key's own withdrawals of its account's USDC
  (`withdrawals:write` to quote and create, `portfolio:read` to read):
  - `quote({ amountAtomic, network, address }, opts?)`:
    `GET /v1/withdrawals/quote`. What a withdrawal would do now: its route,
    fee bounds, the least it would deliver, what is available, the daily
    room, the networks allowed, and the `refusal` a create would meet. It
    binds nothing.
  - `create({ amountAtomic, destination }, opts?)`: `POST /v1/withdrawals`.
    Chooses an `Idempotency-Key` once per call (or takes the caller's) and
    sends it on each of its own retries; returns the withdrawal, `outcome`
    (`created` or `existing`) and the key.
  - `list({ cursor?, limit?, status? }?, opts?)` and `get(withdrawalId)`:
    every withdrawal of the account, whichever channel asked.
  - `waitFor(withdrawalId, { timeoutMs?, pollIntervalMs?, onStatus?,
signal? }?)`: polls to `completed`, `failed` or `cancelled`, pausing 2 s
    and doubling to 30 s; 10 minutes by default.
- `kash.deposits`, the account's direct USDC deposits on Solana
  (`portfolio:read`): `list({ cursor?, limit?, since? }?)` (at most 50 a
  page; `since` is any ISO 8601 instant, sent in UTC, the only form the API
  takes), `get(depositId)` and `waitFor({ minAmountAtomic, since?,
timeoutMs?, pollIntervalMs?, onBalance?, signal? })`, which reads the
  balance no faster than every 30 s and the deposit history only when Kash
  has read the chain since its last round, and resolves once the deposits
  since `since` add up to `minAmountAtomic`.
- `balance.get()` returns `depositsCheckedAt`, when Kash last read the
  account's Solana history for deposits (a user key reading its own
  account).
- `kash.accounts.rotateSecret(signupId, { accountSecret, newAccountSecret },
opts?)`: `POST /v1/accounts/{signupId}/secret/rotate`. The caller makes
  the new secret (`generateAccountSecret()`) and stores it before calling;
  one `Idempotency-Key` per call, reused on its own retries, so a lost
  answer is recovered by the same request within 24 hours.
- `webhookUrl` on `accounts.issueKey()` and `accounts.recover()`: the key's
  webhooks go there, and the issued key carries `webhookSecret` once.
- `ACCOUNT_KEY_SCOPES` gains `withdrawals:write` (issued only when asked
  for); a key request may name up to all of them.
- The `security.event` webhook (`action` open: `created`, `recovered`,
  `account_secret_rotated`; `keyPrefix`; `occurredAt`), and
  `AccountSecurityEventAction` gains `account_secret_rotated` and
  `withdrawal_requested`.
- `KASH_ERROR_CODE` gains `WITHDRAWAL_EARLY_ACCESS_REQUIRED`,
  `WITHDRAWAL_WALLET_UNAVAILABLE`, `ACCOUNT_SECRET_UNCHANGED` and
  `WEBHOOK_URL_INVALID`.
- The `@kashdao/sdk/money` entry: the withdrawal and deposit schemas,
  `FINAL_WITHDRAWAL_STATUSES`, `DEPOSIT_READ_WINDOW_MS`, `DEPOSITS_PAGE_MAX`
  (50, the largest deposit page), and
  `WithdrawalsClient` and `DepositsClient` as types. Its `size-limit` cap is
  2.5 KB (measured 1.97 KB).
- `@kashdao/sdk/testing`: the mock's `withdrawals`, `deposits` and
  `accounts.rotateSecret`, which run the real client's client-side checks.
  The entry's `size-limit` cap rises from 12 KB to 14 KB (measured
  13.21 KB). The main entry stays within its 24 KB cap (20.98 KB).
- `KASH_ERROR_CODE` names every code a generally available route of the
  API returns: 100 codes, up from 60. The 40 added are the authentication
  codes (`API_KEY_MISSING`, `API_KEY_MALFORMED`, `API_KEY_INVALID`,
  `API_KEY_EXPIRED`, `REQUEST_SIGNATURE_INVALID`, `ORGANIZATION_INACTIVE`),
  `LOCATION_REFUSED` (403, any request from a country or region where Kash
  is not available; the edge firewall's answer is `application/json` with
  no `requestId`), the general codes (`API_VERSION_UNSUPPORTED`,
  `RESOURCE_NOT_FOUND`, `INTERNAL_ERROR`, `REQUEST_TIMEOUT`), the market,
  trade and confirmation codes, the redemption, revenue-share and dispute
  codes, and the webhook codes. The 17 `COMPETITION_*` codes are left out while
  those routes are not generally available. A monorepo contract test now
  pins the constant against the API's catalogue in both directions, so a
  release cannot ship with a code missing.

## [0.6.0] — 2026-12-08

### Breaking (API diff against 0.5.0)

Generated by `scripts/api-diff.ts` against the published 0.5.0: every
export whose public type changed is listed once, under the reason it
changed (`--check-changelog` holds this list to the script's output). No
export was removed or moved. Every group is additive: code that only reads
these types or calls these methods keeps compiling, while code that builds
the objects or implements the interfaces itself may need the new members.

**Trades gain the exact-share sell preview** (additive). `CreateTradeBody`
takes an optional `exactShareSell` and every trade type and schema an
optional `tokensSoldWad`.

- `AwaitingConfirmationTrade`
- `CompletedTrade`
- `ConfirmTradeResponse`
- `CreateTradeAcceptedResponse`
- `CreateTradeBody`
- `CreateTradeCreatedResponse`
- `CreateTradeResponse`
- `FailedTrade`
- `GetTradeResponse`
- `ListTradesResponse`
- `PendingTrade`
- `RejectedTrade`
- `TerminalTrade`
- `TradeCreateResult`
- `TradeResource`
- `TradesClient`
- `WaitForCompletionOptions`
- `isAwaitingConfirmation`
- `isCompletedTrade`
- `isFailedTrade`
- `isPendingTrade`
- `isRejectedTrade`
- `isTerminalTrade`
- `schemas:ConfirmTradeResponseSchema`
- `schemas:CreateTradeAcceptedResponseSchema`
- `schemas:CreateTradeBodySchema`
- `schemas:CreateTradeCreatedResponseSchema`
- `schemas:CreateTradeResponseSchema`
- `schemas:GetTradeResponseSchema`
- `schemas:ListTradesResponseSchema`
- `schemas:TradeResourceSchema`
- `testing:DEFAULT_COMPLETED_TRADE`
- `testing:DEFAULT_TRADE`
- `testing:MockTradesOverrides`

**The client and its mock gain `marketRequests`** (additive).

- `KashClient`
- `testing:MockKashClient`
- `testing:MockKashClientOverrides`

**The problem codes name the market request errors** (additive).
`KASH_ERROR_CODE` gains `MARKET_REQUEST_NOT_FOUND`,
`MARKET_REQUEST_SUBMIT_BLOCKED`, `MARKET_REQUEST_CONFLICT`,
`MARKET_REQUEST_NOT_READY`, `MARKET_REQUEST_NOT_WRITABLE`,
`MARKET_REQUEST_TEMPLATE_REFUSED`,
`MARKET_REQUEST_ANNOUNCEMENT_REVIEW_REQUIRED`,
`MARKET_REQUEST_LAUNCH_BOOST_EXISTS`, `MARKET_REQUEST_LAUNCH_FIXED`,
`MARKET_REQUEST_NOT_WITHDRAWABLE`, `MARKET_REQUEST_CHAIN_UNSUPPORTED`,
`MARKET_REQUEST_LAUNCH_EXTRAS_UNAVAILABLE`, `CREATOR_WALLET_REQUIRED` and
`CREATOR_X_ACCOUNT_REQUIRED`.

- `KashErrorCode`
- `KnownKashErrorCode`

### Validation changes (schema corpus against 0.5.0)

None: every schema 0.5.0 exports accepts and refuses the same inputs.

### Added

- **Preview:** `kash.marketRequests`, the market creation API's market
  requests (`markets:write`): quote, submit, follow and withdraw the draft a
  market conversation produced. `list({ cursor?, limit?, conversationId? }?, opts?)`,
  `get(requestId, opts?)`, `quote(requestId, opts?)`,
  `submit(requestId, { expectedSponsoredAtomic?, expectedYouPayAtomic?, launch? }?, opts?)`,
  `withdraw(requestId, opts?)` and
  `waitForStatus(requestId, { until?, timeoutMs?, pollIntervalMs?, onStatus?, signal?, account? }?)`.
  Every method takes `account` for a partner key. The routes answer
  `503 ROUTE_DISABLED` (`KashMaintenanceError`) until the market creation API
  launches, and this surface may change in a minor release before then.
  `submit` and `withdraw` are keyed by the SDK (pass `idempotencyKey` to make
  a retry of the whole call safe) and return `{ submission }` and
  `{ marketRequest }` with `idempotentReplay`, read from the
  `Idempotent-Replay` header. The submit body is checked client-side, so a
  launch extra the API does not offer yet fails before the round trip.
  Request ids are UUIDs, sent lower-case.
- The status, park reason, fee payer, sponsorship status, launch mode and
  poster are open: a value Kash adds later parses as its string. The launch
  choice of a submit (`auto`, `kash_and_x`, `kash_only`) is closed.
- `MarketRequestQuote` is a union discriminated by `submittable`: a
  submittable quote always carries `sponsorship` and `affordability`, so
  narrowing on `quote.submittable` gives the price with no null check. A
  quote that is not submittable carries them as null when nothing was
  judged (a request no submit accepts). `MarketRequestQuoteSchema` refuses
  a submittable quote without them, so a broken answer fails to parse
  instead of reading as a blocked submit.
- `waitForStatus` stops by default on `live`, `failed`, `rejected`,
  `withdrawn` or `changes_requested`, and never on a status it does not
  know; defaults 600 s and 10 s. It refuses a `pollIntervalMs` below 1 s or
  above 2,147,483,647 ms, and a `timeoutMs` that is not a finite number of 0
  or more, with `KashValidationError` before any request.
- `isMarketRequestSubmitBlocked(err)`, from `@kashdao/sdk/market-requests`,
  narrows a `422 MARKET_REQUEST_SUBMIT_BLOCKED` and its
  `extensions.blockers` (the quote's blocker shape), for an error thrown by
  any entry or copy of the SDK; it answers false when the list is missing or
  malformed. `MarketRequestSubmitBlockedError` is the narrowed type.
- `@kashdao/sdk/market-requests`: the types and schemas of market requests
  (`MarketRequestResource`, `MarketRequestSummary`, `MarketRequestQuote`,
  `MarketRequestSubmission`, `MarketRequestBlocker`, `MarketRequestStatus`,
  `SubmitMarketRequestBody`, the response envelopes, the client's options
  and results, and `MarketRequestsClient` as a type), size-capped at 2 KB.
- `@kashdao/sdk/testing`: `createMockKashClient` gains `marketRequests`,
  with the real client's parameter lists and client-side checks, and the
  wire-shape-valid `DEFAULT_MARKET_REQUEST`, `DEFAULT_MARKET_REQUEST_SUMMARY`,
  `DEFAULT_MARKET_REQUEST_QUOTE` and `DEFAULT_MARKET_REQUEST_SUBMISSION`.
  The entry's cap rises from 9 KB to 11 KB (10.24 kB brotli).
- **Preview (Solana devnet):** exact-share sells. `trades.create` takes
  `exactShareSell: { tokensInWad, minPriceWad }` on a sell (refused on a
  buy): `tokensInWad` the shares to sell (WAD, up to 2^128 - 1) and
  `minPriceWad` the lowest price per share accepted (WAD, from 1 to
  1000000000000000000). It needs the client's `apiVersion` set to `2026-12-07`; with any
  other version the SDK throws `KashValidationError`
  (`SDK_EXACT_SHARE_SELL_VERSION_REQUIRED`) before sending. A trade sold this
  way reports `tokensSoldWad`.

### Changed

- `trades.waitForCompletion`, `partnerAccounts.waitUntilActive`,
  `partnerAccounts.withdrawals.waitForCompletion` and
  `marketConversations.waitForReply` check their timing before the first
  request. A `timeoutMs` that is not a finite number of 0 or more, or a
  `pollIntervalMs` below 1 ms (250 ms for `waitForReply`, as before) or above
  2,147,483,647 ms, now throws `KashValidationError`. In 0.5.0 a `NaN`
  timeout never expired and an interval above that ceiling fired after
  1 ms, so the call could poll the API without pause. Defaults are
  unchanged.

## [0.5.0] — 2026-11-22

### Breaking (API diff against 0.4.0)

Generated by `scripts/api-diff.ts` against the published 0.4.0: every
export whose public type changed is listed once, under the reason it
changed (`--check-changelog` holds this list to the script's output). No
export was removed or moved. Entries marked additive do not break code that
only calls them.

**`payout.completed` reaches user keys, and the webhook unions gain
`position.claimable` (breaking, types).** `PayoutCompletedPayload` has a
partner key's shape and a user key's shape, so `accountId` and `externalId`
are `string | undefined` until narrowed (Changed). A `switch` over
`event.type` with an exhaustiveness check also needs a `position.claimable`
case or a `default`.

- `ConstructedWebhookEvent`
- `WebhookEvent`
- `WebhookEventType`
- `schemas:PayoutCompletedPayloadSchema`
- `schemas:WebhookEventSchema`
- `testing:MockWebhooksOverrides`
- `webhooks:PayoutCompletedPayload`
- `webhooks:PayoutCompletedPayloadSchema`

**Partner destinations name five more networks** (additive; the network
type was already open). `PartnerDestinationNetwork` adds `base`,
`ethereum`, `arbitrum`, `optimism` and `polygon`, and every type, schema and
fixture that carries a destination follows it.

- `partner:CreatePartnerAccountBody`
- `partner:CreatePartnerWithdrawalResponse`
- `partner:GetPartnerAccountResponse`
- `partner:GetPartnerWithdrawalResponse`
- `partner:ListPartnerAccountsResponse`
- `partner:ListPartnerWithdrawalsResponse`
- `partner:PartnerAccountCreateResult`
- `partner:PartnerAccountResource`
- `partner:PartnerAccountsClient`
- `partner:PartnerDestination`
- `partner:PartnerDestinationInput`
- `partner:PartnerDestinationNetwork`
- `partner:PartnerWithdrawalCreateResult`
- `partner:PartnerWithdrawalQuote`
- `partner:PartnerWithdrawalQuoteResponse`
- `partner:PartnerWithdrawalResource`
- `partner:UpdatePartnerAccountBody`
- `partner:WaitForWithdrawalOptions`
- `partner:WaitUntilActiveOptions`
- `partner:WritePartnerAccountResponse`
- `schemas:AccountDestinationChangedPayloadSchema`
- `schemas:CreatePartnerAccountBodySchema`
- `schemas:CreatePartnerWithdrawalResponseSchema`
- `schemas:GetPartnerAccountResponseSchema`
- `schemas:GetPartnerWithdrawalResponseSchema`
- `schemas:ListPartnerAccountsResponseSchema`
- `schemas:ListPartnerWithdrawalsResponseSchema`
- `schemas:PartnerAccountResourceSchema`
- `schemas:PartnerDestinationInputSchema`
- `schemas:PartnerDestinationNetworkSchema`
- `schemas:PartnerDestinationSchema`
- `schemas:PartnerWithdrawalQuoteResponseSchema`
- `schemas:PartnerWithdrawalQuoteSchema`
- `schemas:PartnerWithdrawalResourceSchema`
- `schemas:UpdatePartnerAccountBodySchema`
- `schemas:WithdrawalCompletedPayloadSchema`
- `schemas:WithdrawalFailedPayloadSchema`
- `schemas:WithdrawalSubmittedPayloadSchema`
- `schemas:WritePartnerAccountResponseSchema`
- `testing:DEFAULT_PARTNER_ACCOUNT`
- `testing:DEFAULT_PARTNER_WITHDRAWAL`
- `testing:DEFAULT_PARTNER_WITHDRAWAL_QUOTE`
- `testing:MockPartnerAccountsOverrides`
- `webhooks:AccountDestinationChangedPayload`
- `webhooks:AccountDestinationChangedPayloadSchema`
- `webhooks:PartnerDestination`
- `webhooks:PartnerDestinationNetwork`
- `webhooks:PartnerDestinationNetworkSchema`
- `webhooks:PartnerDestinationSchema`
- `webhooks:WithdrawalCompletedPayload`
- `webhooks:WithdrawalCompletedPayloadSchema`
- `webhooks:WithdrawalFailedPayload`
- `webhooks:WithdrawalFailedPayloadSchema`
- `webhooks:WithdrawalSubmittedPayload`
- `webhooks:WithdrawalSubmittedPayloadSchema`

**`partnerAccounts.withdrawals.create` takes an optional `destination`**
(additive).

- `partner:CreatePartnerWithdrawalBody`
- `partner:PartnerWithdrawalsClient`
- `schemas:CreatePartnerWithdrawalBodySchema`
- `testing:MockPartnerWithdrawalsOverrides`

**New members on the client and the mock (additive).** The
`marketConversations` sub-client, `portfolio.claimable()`, and their mock
overrides. Code that only calls these keeps compiling.

- `KashClient`
- `PortfolioClient`
- `testing:MockKashClient`
- `testing:MockKashClientOverrides`
- `testing:MockPortfolioOverrides`

**New problem codes (additive).** `KASH_ERROR_CODE` and its types name
`DESTINATION_MISMATCH`, `RECIPIENT_NOT_ALLOWED`, `DAILY_LIMIT_EXCEEDED`,
`WITHDRAWAL_NETWORK_DISABLED`, `MARKET_CONTENT_REFUSED`,
`MARKET_CREATION_DAILY_LIMIT_REACHED`, `MARKET_CONVERSATION_NOT_FOUND` and
`MARKET_CONVERSATION_NOT_WRITABLE`. An exhaustive `switch` over
`KnownKashErrorCode` needs the new cases.

- `KashErrorCode`
- `KnownKashErrorCode`

**`SDK_VERSION` is `'0.5.0'`** (the value, as every release).

- `SDK_VERSION`

### Validation changes (schema corpus against 0.4.0)

`scripts/api-diff.ts` ran its fixed corpus (39,982 inputs) through the 92
schemas exported by both 0.4.0 and this release, and none of them accepts or
parses an input differently.

### Added

- **Preview:** `kash.marketConversations`, the market creation API's
  conversations (`markets:write`): `start(opts?)`,
  `sendMessage(conversationId, { content, declaredAction?, timezone? }, opts?)`,
  `list(params?, opts?)`, `get(conversationId, opts?)`,
  `messages(conversationId, { after?, limit? }?, opts?)` and
  `waitForReply(conversationId, { message, after?, timeoutMs?, pollIntervalMs?, onStatus?, signal?, account? })`.
  Every method takes `account` for a partner key. The routes answer
  `503 ROUTE_DISABLED` (`KashMaintenanceError`) until the market creation API
  launches, and this surface may change in a minor release before then.
  `start` and `sendMessage` return `{ conversation }` and `{ message }` with
  `idempotentReplay`, read from the `Idempotent-Replay` header (the body's `_meta.idempotent` is always `false`
  on these routes). The message body is checked client-side; `timezone` only
  for length, since the API resolves it. Conversation ids are sent lower-case.
- `TranscriptPage` (a type, from `@kashdao/sdk/market-conversations`): the
  transcript's page type. It follows the API's `after`
  position, which stays set on the last page, and stops iterating on
  `hasMore: false`; `pages()` walks page by page. A read from the start that
  finds nothing (before the first turn, or while the assistant is writing
  one) answers an empty page with `after` null: read from the start again.
- `waitForReply` resolves `replied`, `failed` or `superseded` with the new
  turns (one per `turnNumber`, highest `revision`) and the `after` to keep;
  defaults 180 s and 3 s. It refuses a `pollIntervalMs` below 250 ms or
  above 2,147,483,647 ms, and a `timeoutMs` that is not a finite number of 0
  or more, with `KashValidationError` before any request; `timeoutMs` is
  approximate:
  the last poll runs to its end, its requests' retries included.
- `isMarketContentRefusal(err)`, from `@kashdao/sdk/market-conversations`,
  narrows a `422 MARKET_CONTENT_REFUSED` and its `extensions.reason`, for an
  error thrown by any entry or copy of the SDK (`MarketContentRefusalError`
  is the narrowed type); `KASH_ERROR_CODE` names `MARKET_CONTENT_REFUSED`,
  `MARKET_CREATION_DAILY_LIMIT_REACHED`, `MARKET_CONVERSATION_NOT_FOUND` and
  `MARKET_CONVERSATION_NOT_WRITABLE`.
- Types `MarketConversationResource`, `MarketConversationState`,
  `MarketConversationStatus`, `MarketConversationMessageResource`,
  `MarketConversationMessageStatus`, `MarketConversationTurn`,
  `MarketConversationRole`, `MarketContentRefusalReason`,
  `SendMarketConversationMessageBody`, `TranscriptPagination`, the response
  envelopes, the client's options and results (with `ConversationMessageRef`
  and `IdempotentReplayFact`), and `MarketConversationsClient` (a type), and
  their schemas, all from `@kashdao/sdk/market-conversations`.
- `createMockKashClient({ marketConversations })` in `@kashdao/sdk/testing`,
  with the `DEFAULT_MARKET_CONVERSATION*` fixtures.
- `partnerAccounts.withdrawals.create` accepts an optional `destination`
  (`{ network, address }`), which must be the account's registered
  destination; the API answers `DESTINATION_MISMATCH` otherwise.
- `KASH_ERROR_CODE` names `DESTINATION_MISMATCH`, `RECIPIENT_NOT_ALLOWED`,
  `DAILY_LIMIT_EXCEEDED` and `WITHDRAWAL_NETWORK_DISABLED`, which partner
  withdrawals raise once the unified withdrawal limits are enabled for them.
- `PartnerDestinationNetwork` names `base`, `ethereum`, `arbitrum`,
  `optimism` and `polygon` beside `solana` and `arc`: a partner account may
  register a destination on any of them while withdrawals to it are open,
  and the account creation and change calls raise
  `WITHDRAWAL_NETWORK_DISABLED` while they are not. The type was already
  open, so code that handles an unknown network keeps working (minor).
- The `position.claimable` webhook: a market's winnings or cancel refunds
  opened for claiming. `constructEvent` parses it into
  `PositionClaimablePayload` (`marketId`, `kind`, and `outcomes` with their
  shares). Unlike the partner webhooks it reaches any key, in one of two
  shapes: a partner key's delivery names the account by both `accountId` and
  `externalId`, a user key's carries neither, and a body with only one of the
  two is refused. Narrowing on `accountId` gives `externalId` as a string. It
  has no amount; read it with `portfolio.claimable()` before showing the
  claim. `PositionClaimablePayload` and its schema are exported from
  `@kashdao/sdk/claimable` and `@kashdao/sdk/webhooks`.
- `portfolio.claimable(params?, opts?)`: `GET /v1/portfolio/claimable`, every
  position the account can claim now with `redemptions.create`, each with the
  chain's quote for the claim (`quotedAmountAtomic`, `null` with
  `quoteStatus: 'unavailable'` when it could not be read) and its
  `claimStatus`: `claimable`, `claim_failed` (an earlier claim failed in a
  way a new claim cannot replace) or `claims_paused` (Kash has paused
  claiming, so `redemptions.create` would refuse every claim now). Takes the optional `marketId` filter and the `account`
  option, as `portfolio.positions()` does. Types `ClaimablePositionResource`,
  `ClaimablePositionsResponse` and `ListClaimableParams`, and schemas
  `ClaimablePositionResourceSchema` and `ClaimablePositionsResponseSchema`,
  from `@kashdao/sdk/claimable`.
- The `@kashdao/sdk/claimable` entry: the types and schemas of claiming. The
  root and `@kashdao/sdk/schemas` entries are unchanged; claiming is served
  from its own entry so neither grows.
- The `@kashdao/sdk/market-conversations` entry (preview): the types, schemas
  and content-refusal guard of market conversations, served from their own
  entry for the same reason (size cap 2 KB). The methods stay on the client
  as `kash.marketConversations`. `MarketConversationsClient` and
  `TranscriptPage` are exported as types: the client builds both, and a class
  copied into this entry's bundle would never match the root's under
  `instanceof`.

### Changed

- The `@kashdao/sdk/testing` size cap rises from 8 KB to 9 KB for the market
  conversations mock (measured 8.84 kB). It is a test-only entry and never
  reaches a production bundle; the other caps are unchanged.
- `partnerAccounts.withdrawals.quote` refuses a `destination` in its params
  client-side: a quote is always for the registered destination.
- `trades.waitForCompletion`, `partnerAccounts.waitUntilActive` and
  `partnerAccounts.withdrawals.waitForCompletion` refuse, with
  `KashValidationError` (`SDK_VALIDATION`) before any request, a `timeoutMs`
  that is not a finite number of 0 or more and a `pollIntervalMs` below 1 ms
  or above 2,147,483,647 ms. Each of these values (0, a negative number,
  NaN, Infinity, or a delay a timer cuts to about 1 ms) used to make the wait
  poll without pause or never time out.
- **Breaking (types):** `payout.completed` now reaches user keys as well as
  partner keys, so `PayoutCompletedPayload` has the two shapes
  `PositionClaimablePayload` has: a partner key's delivery names the account
  by both `accountId` and `externalId`, a user key's carries neither, and a
  body with only one of the two is refused. `accountId` and `externalId` are
  now `string | undefined`; narrowing on `accountId` gives `externalId` as a
  string. A partner key's deliveries are unchanged on the wire.

## [0.4.0] — 2026-11-12

Everything a partner integrating the partner public API v1 needs: its REST
surface, the `account` option for acting for one of its users, the partner
webhooks, typed problem codes, and response parsing that keeps working when
the API adds a field or a value.

### Breaking (API diff against 0.3.2)

Generated by `scripts/api-diff.ts` against the published 0.3.2: every
export whose public type changed is listed once, under the reason it
changed, including Zod schemas whose schema object changed while what they
parse did not (`--check-changelog` holds this list to the script's output).
The schemas are the only exports removed from the root entry, and each is
still exported from `@kashdao/sdk/schemas`. Entries marked additive do not
break code that only calls them.

**Every Zod schema moved from `@kashdao/sdk` to `@kashdao/sdk/schemas`.**
The root entry keeps the client, errors, guards and types. Each of the 57 schemas
it exported in 0.3.2 is now imported from `@kashdao/sdk/schemas`, with the
same name; the types inferred from them stay on the root. Migration: change
the import path (`import { TradeResourceSchema } from
'@kashdao/sdk/schemas'`). Code that composes or inspects the schemas
already needs changes for zod 4 (Changed), so both land in the same edit.
The three below changed in no other way; the other 54 are listed under
their other change.

- `AmbassadorTokenSchema`
- `ClientRequestIdSchema`
- `UsdcAmountSchema`

**`constructEvent` can return an unknown event (types).** It returns
`ConstructedWebhookEvent` (`WebhookEvent | UnknownWebhookEvent`), and the
webhook unions gain the eight partner events. A 0.3.x handler that reads
`event.data` after `switch (event.type)` no longer compiles (`event.data` is
`unknown` because the unknown arm's `type` is any string). Migration: `if
(isUnknownWebhookEvent(event)) return;` before the switch; a `switch` with
an exhaustiveness check also needs the partner cases or a `default`.

- `WebhookEvent`
- `WebhookEventSchema`
- `WebhookEventType`
- `WebhooksClient`

**`err.code` is `KashErrorCode` and every error carries
`retryAfterSeconds`.** `KashErrorCode` is the known codes plus any string,
so reading `code` as a `string` still compiles; code that assigns a
`KashError` to a structural type spelling `code: string` exactly may need
`KashErrorCode`. `KashRateLimitErrorInit` is now an alias of
`KashErrorInit`.

- `KashAbortedError`
- `KashAuthenticationError`
- `KashAuthorizationError`
- `KashConfigurationError`
- `KashConfigurationErrorInit`
- `KashConflictError`
- `KashError`
- `KashErrorInit`
- `KashMaintenanceError`
- `KashNetworkError`
- `KashNotFoundError`
- `KashRateLimitError`
- `KashRateLimitErrorInit`
- `KashServerError`
- `KashTimeoutError`
- `KashValidationError`
- `KashWebhookSignatureError`

**Markets gain `category`, `subcategory` and `chain`** (additive fields;
`chain` is open), and `markets.list` takes them as filters.

- `GetMarketResponse`
- `GetMarketResponseSchema`
- `ListMarketsParams`
- `ListMarketsResponse`
- `ListMarketsResponseSchema`
- `MarketResource`
- `MarketResourceSchema`
- `MarketsClient`
- `testing:DEFAULT_MARKET`
- `testing:MockMarketsOverrides`

**New members on the client, its options and the mock (additive).** The
`balance` and `partnerAccounts` sub-clients, the `account` option on trade,
redemption, portfolio and trace calls, and their mock overrides. Code that
only calls these keeps compiling.

- `CreateRedemptionOptions`
- `CreateTradeOptions`
- `KashClient`
- `testing:MockKashClient`
- `testing:MockKashClientOverrides`

**Zod 3 schema methods are gone from schemas whose parsed type did not
change.** These schemas parse exactly what they parsed in 0.3.2, but each is
now a zod 4 schema object, so its Zod API changed. `TradeSideSchema` and
`QuoteActionSchema` lose `.Values` and `.Enum` (read `.enum` or `.options`
instead); object schemas lose `.deepPartial()`, and code calling
`.innerType()` on a refined object reads `.shape` directly. Code that only
calls `.parse()` or `.safeParse()`, or uses the inferred types, is
unaffected. Every zod 4 API change: https://zod.dev/v4/changelog.

- `AccountUsageResponseSchema`
- `AccountUsageSchema`
- `ConfirmTradeBodySchema`
- `CreateRedemptionBodySchema`
- `CreateTradeBodySchema`
- `MarketOutcomeSchema`
- `MetaSchema`
- `PaginationSchema`
- `PortfolioSummaryResponseSchema`
- `PortfolioSummarySchema`
- `PositionResourceSchema`
- `PositionsResponseSchema`
- `ProblemDetailsSchema`
- `QuoteActionSchema`
- `QuoteBuyDetailSchema`
- `QuoteDetailSchema`
- `QuoteSellDetailSchema`
- `RedeliverWebhookEventSchema`
- `RedeliverWebhookResponseSchema`
- `RotateWebhookSecretResponseSchema`
- `TraceRetentionSchema`
- `TradeMetadataSchema`
- `TradeSideSchema`

**`RetryHookEvent.reason` gains `'idempotency_in_progress'`.** A `switch` on
it with an exhaustiveness check needs the new case.

- `RetryHookEvent`

**`SDK_VERSION` is `'0.4.0'`** (the value, as every release).

- `SDK_VERSION`

**Response value sets are open, and the account option reaches every
account-scoped method.** Each type below now carries an open value set (the
known values plus any string, `T | (string & {})`) for a status, side, kind, reason or chain, and
the account-scoped clients and their options take `account`. Assigning one
of these values to a closed union, or an exhaustive `switch` without
`default`, no longer compiles; the schema runtime changes are described
under Changed. The Zod schemas listed are those whose parsed type changed.

- `AwaitingConfirmationTrade`
- `CompletedTrade`
- `ConfirmTradeResponse`
- `ConfirmTradeResponseSchema`
- `CreateRedemptionResponse`
- `CreateRedemptionResponseSchema`
- `CreateTradeAcceptedResponse`
- `CreateTradeAcceptedResponseSchema`
- `CreateTradeCreatedResponse`
- `CreateTradeCreatedResponseSchema`
- `CreateTradeResponse`
- `CreateTradeResponseSchema`
- `FailedTrade`
- `GetTraceResponse`
- `GetTraceResponseSchema`
- `GetTradeResponse`
- `GetTradeResponseSchema`
- `ListPredictionsResponse`
- `ListPredictionsResponseSchema`
- `ListTradesResponse`
- `ListTradesResponseSchema`
- `ListWebhookEventsParams`
- `ListWebhookEventsResponse`
- `ListWebhookEventsResponseSchema`
- `MarketNotTradeableReason`
- `MarketNotTradeableReasonSchema`
- `MarketResolutionState`
- `MarketResolutionStateSchema`
- `MarketStatus`
- `MarketStatusSchema`
- `PendingTrade`
- `PortfolioClient`
- `PredictionResource`
- `PredictionResourceSchema`
- `Quote`
- `QuoteMarketSummary`
- `QuoteMarketSummarySchema`
- `QuoteResponse`
- `QuoteResponseSchema`
- `QuotesClient`
- `RedemptionCreateResult`
- `RedemptionKind`
- `RedemptionKindSchema`
- `RedemptionResource`
- `RedemptionResourceSchema`
- `RejectedTrade`
- `TERMINAL_TRADE_STATUSES`
- `TerminalTrade`
- `TraceEvent`
- `TraceEventData`
- `TraceEventDataSchema`
- `TraceEventSchema`
- `TraceResource`
- `TraceResourceSchema`
- `TracesClient`
- `TradeCompletedPayload`
- `TradeCompletedPayloadSchema`
- `TradeConfirmationRequiredPayload`
- `TradeConfirmationRequiredPayloadSchema`
- `TradeCreateResult`
- `TradeFailedPayload`
- `TradeFailedPayloadSchema`
- `TradeResource`
- `TradeResourceSchema`
- `TradeStatus`
- `TradeStatusSchema`
- `TradesClient`
- `WaitForCompletionOptions`
- `WebhookEventResource`
- `WebhookEventResourceSchema`
- `isAwaitingConfirmation`
- `isCompletedTrade`
- `isFailedTrade`
- `isPendingTrade`
- `isRejectedTrade`
- `isTerminalTrade`
- `testing:DEFAULT_COMPLETED_TRADE`
- `testing:DEFAULT_PREDICTION`
- `testing:DEFAULT_QUOTE_BUY`
- `testing:DEFAULT_QUOTE_SELL`
- `testing:DEFAULT_REDEMPTION`
- `testing:DEFAULT_TRACE`
- `testing:DEFAULT_TRADE`
- `testing:DEFAULT_WEBHOOK_EVENT`
- `testing:MockPortfolioOverrides`
- `testing:MockQuotesOverrides`
- `testing:MockTracesOverrides`
- `testing:MockTradesOverrides`
- `testing:MockWebhooksOverrides`

### Validation changes (schema corpus against 0.3.2)

The type-level list above cannot see what a schema accepts at runtime.
`scripts/api-diff.ts` therefore also runs a fixed corpus of inputs through
every schema exported by both 0.3.2 and this release (28,996 inputs across
57 schemas) and lists every schema where the two disagree;
`--check-changelog` holds this list to its output. Every difference found
falls into one of three classes:

- **Open value sets accept any string.** A status, side, kind, reason or
  resolution field (and the enum schemas `MarketStatusSchema`,
  `TradeStatusSchema`, `RedemptionKindSchema`, `MarketResolutionStateSchema`
  and `MarketNotTradeableReasonSchema` themselves) accepts a value 0.3.2
  rejected. Described under Changed, with the migration.
- **Integers must be safe integers.** Under zod 4, an integer field (a
  count, an index, a chain id, a limit) rejects a number above
  `Number.MAX_SAFE_INTEGER` (2^53 - 1), which 0.3.2 accepted. No such value
  is sent by the API, and JavaScript cannot represent one exactly.
- **Two trace schemas strip unknown keys.** `TraceEventDataSchema` and
  `TraceRetentionSchema` were strict in 0.3.2 and failed a whole
  `traces.get()` response on a field the server added; they now drop it, as
  every other response schema does (described under Changed).

The corpus is a sample, not a proof, and neither check sees defaults the
client applies, retry behaviour or error classification: those changes are
described under Changed.

- `AccountUsageResponseSchema`
- `AccountUsageSchema`
- `ConfirmTradeResponseSchema`
- `CreateRedemptionResponseSchema`
- `CreateTradeAcceptedResponseSchema`
- `CreateTradeBodySchema`
- `CreateTradeCreatedResponseSchema`
- `CreateTradeResponseSchema`
- `GetMarketResponseSchema`
- `GetTraceResponseSchema`
- `GetTradeResponseSchema`
- `ListMarketsResponseSchema`
- `ListPredictionsResponseSchema`
- `ListTradesResponseSchema`
- `ListWebhookEventsResponseSchema`
- `MarketNotTradeableReasonSchema`
- `MarketOutcomeSchema`
- `MarketResolutionStateSchema`
- `MarketResourceSchema`
- `MarketStatusSchema`
- `PaginationSchema`
- `PortfolioSummaryResponseSchema`
- `PortfolioSummarySchema`
- `PositionResourceSchema`
- `PositionsResponseSchema`
- `PredictionResourceSchema`
- `ProblemDetailsSchema`
- `QuoteBuyDetailSchema`
- `QuoteDetailSchema`
- `QuoteMarketSummarySchema`
- `QuoteResponseSchema`
- `QuoteSellDetailSchema`
- `RedeliverWebhookEventSchema`
- `RedeliverWebhookResponseSchema`
- `RedemptionKindSchema`
- `RedemptionResourceSchema`
- `TraceEventDataSchema`
- `TraceEventSchema`
- `TraceResourceSchema`
- `TraceRetentionSchema`
- `TradeCompletedPayloadSchema`
- `TradeConfirmationRequiredPayloadSchema`
- `TradeFailedPayloadSchema`
- `TradeResourceSchema`
- `TradeStatusSchema`
- `WebhookEventResourceSchema`
- `WebhookEventSchema`

### Added

- **Partner accounts.** `kash.partnerAccounts` (`PartnerAccountsClient`)
  wraps `/v1/partner/accounts` for partner keys with the `partner:accounts`
  scope: `create`, `get`, `findByExternalId` (the account, or `null`),
  `list` (a `Page`), `update` (destination and/or country), `suspend`,
  `reactivate`, `release` and `waitUntilActive` (polls until active;
  rejects with `ACCOUNT_NOT_ACTIVE` on `provisioning_failed`, `released` or
  `suspended`, and on timeout). `create` returns
  `{ account, outcome, idempotentReplay }`.
- **One result shape for both partner creates** (`PartnerCreateResult`,
  `PartnerCreateFacts`, `PartnerWriteOutcome`): the resource under its own
  key, `outcome` (`'created'` when this request created it, `'existing'`
  when it already existed and was returned) and `idempotentReplay` (`true`
  exactly when the server replayed its stored response for the
  `Idempotency-Key`). The resource is nested so a field the API adds can
  never collide with these.
- **Partner withdrawals.** `kash.partnerAccounts.withdrawals`
  (`PartnerWithdrawalsClient`): `quote`, `create`, `get`, `list` and
  `waitForCompletion` (polls until `completed`, `failed` or `cancelled`).
  `create` requires an `idempotencyKey`, in its type and at runtime, so a
  retry can never withdraw twice, and returns
  `{ withdrawal, outcome, idempotentReplay }`. Partner `list` limits are
  checked (1 to 100) before sending.
- **Balance.** `kash.balance.get()` (`BalanceClient`) returns the acting
  account's on-chain USDC, the amount held by pending withdrawals and what
  is available, as integer strings in USDC atomic units.
- **The `account` option** (`AccountRequestOverrides`), sent as the
  `Kash-Account` header, on every method whose route accepts it: `balance`,
  `trades` (including `waitForCompletion`), `portfolio` (including
  `watchPositions`), `redemptions` and `traces`. Markets, quotes, webhooks,
  account usage and the partner routes do not take it, so sending the
  header where the API answers `400 ACCOUNT_HEADER_NOT_ALLOWED` does not
  compile. It is checked as a UUID before sending, and the conditional-GET
  cache keeps a separate entry per account.
- **Typed problem codes.** `KASH_ERROR_CODE` names the codes a partner
  branches on (`ACCOUNT_NOT_ACTIVE`, `INSUFFICIENT_BALANCE`,
  `WITHDRAWAL_BELOW_MINIMUM`, `WITHDRAWALS_HELD`,
  `DESTINATION_NOT_SUPPORTED`, `RELEASE_REQUIRES_EMPTY_ACCOUNT`,
  `ACCOUNT_HEADER_NOT_ALLOWED`, `IDEMPOTENCY_REQUEST_IN_PROGRESS`,
  `IP_NOT_ALLOWED`, the idempotency-key format codes and others), and
  `KashError.code` is typed `KashErrorCode`: those codes plus any string.
- **`retryAfterSeconds` on every `KashError`**: the server's `Retry-After`
  in seconds when it sent one, `undefined` otherwise, so one read covers a
  rate limit, an outage and a hold (`WITHDRAWALS_HELD`, the time left on
  the 24-hour hold). The subclass fields read the same value; `toJSON`
  includes it.
- **Unknown webhook types no longer throw** (a type-level break for 0.3.x
  handlers: see Breaking). After the signature and the
  envelope check, a delivery whose `type` this SDK version does not know
  is returned as an `UnknownWebhookEvent`
  (`{ known: false, id, type, apiVersion, createdAt, data: unknown }`).
  Recognise it with `isUnknownWebhookEvent` and handle unknown types in a
  default branch; past that check `event.type` narrows over the known
  types. A known type that does not match its schema is still refused.
  `constructEvent` now returns `ConstructedWebhookEvent`
  (`WebhookEvent | UnknownWebhookEvent`).
- **In-progress idempotent requests are retried.** A keyed request that
  times out on the client and meets `409 IDEMPOTENCY_REQUEST_IN_PROGRESS`
  on the retry (the server still running the first attempt) is retried
  with the same key inside the normal retry budget, honouring the API's
  `Retry-After`. It never sends such a retry 45 seconds or more after the
  call's first send: the API holds its claim on the key for 60 seconds and
  then lets a new request take it over and run again, so the SDK stops
  15 seconds short. When the conflict reaches the caller, read the
  resource's state before retrying with the same key. The retry hook reports
  `reason: 'idempotency_in_progress'`. A request without a key is never
  retried on it.
- **`trades.create` sends a `clientRequestId` by default.** When the body
  has none, the SDK generates one per call and sends the same one on every
  retry of that call; a `clientRequestId` you pass always wins. Why: the
  `Idempotency-Key` claim lasts 60 seconds, is skipped when the API cannot
  record it, and is released by any error response (including the 503 sent
  when a trade was recorded but its event pipeline was down), and a retry
  after any of those ran the trade route again and could record a second
  trade. The API checks `clientRequestId` against a unique (account,
  clientRequestId) in the database with no time limit, so a repeat of the
  call now returns the trade already recorded (`idempotent: true`). A `409
CLIENT_REQUEST_ID_CONFLICT` on a generated id (a concurrent attempt of the
  same call recorded the trade) is sent once more and returns that trade.
  Visible change: the request body, and `trade.clientRequestId` on
  trades created without one (was `null`, now the generated id). There is
  no opt-out, because no caller is served by one: the id is used only by the
  retries of the call that generated it, and two calls never share one. To
  retry a trade yourself across calls, pass the failed call's
  `err.clientRequestId` (every error `trades.create` throws carries the id
  it sent, as the new optional `KashError.clientRequestId`), or your own
  id. `idempotent: true` on the result can now come from the call's own
  retry, when an earlier attempt recorded the trade and its response was
  lost.
- Two entry points. `@kashdao/sdk/partner` holds the types of the partner
  surface: every new resource, body, envelope, result and option type
  (`PartnerAccountResource`, `PartnerWithdrawalCreateResult`,
  `BalanceResource`, `AccountRequestOverrides` and so on). The methods stay
  on `KashClient`. `@kashdao/sdk/schemas` holds every Zod schema, the new
  ones included (`PartnerAccountResourceSchema`, `UsdcAtomicSchema`,
  `WithdrawalFailedStatusSchema` and so on). The partner webhook payload
  types and schemas are also on `@kashdao/sdk/webhooks`.
- **Value sets the API may grow are open.** The partner webhook
  `reason`, destination `network`, withdrawal `errorCode` and
  `withdrawal.failed` `status`, and the new account and withdrawal
  `status` fields, accept a value this SDK version does not know and keep
  it, instead of `constructEvent` or the read throwing. Their types are the
  known values plus `string`, so the known ones still autocomplete; give a
  `switch` on them a `default`. The envelope, `type`, ids, amounts and
  timestamps stay strict.
- `@kashdao/sdk/testing`: the mock client has `balance` and
  `partnerAccounts` (with `withdrawals`) and the fixtures
  `DEFAULT_PARTNER_ACCOUNT`, `DEFAULT_PARTNER_WITHDRAWAL`,
  `DEFAULT_PARTNER_WITHDRAWAL_QUOTE` and `DEFAULT_BALANCE`.
  `MockKashClient` is now picked from the real client classes, so every
  method takes exactly the real parameters (options and `account`
  included), and the mock applies the real client's checks (UUID ids and
  `account`, idempotency-key format, list limits). Override handlers
  receive the call's options.
- `generateTestWebhookSignature({ payload, secret, timestampMs? })` in
  `@kashdao/sdk/testing` returns the `X-Kash-Signature` value Kash would
  send, for unit-testing a webhook receiver.
- **Withdrawal fee disclosure.** `PartnerWithdrawalQuote` gains
  `networkFeeAtomic` (the most the network fee will cost, including
  creating the destination's USDC account on a first withdrawal to it),
  `networkFeeEstimated` and `totalDebitAtomic` (what leaves the balance:
  amount plus fee when charged on top, the amount on a send-all);
  `PartnerWithdrawalResource` gains `networkFeeAtomic` (the fee charged,
  `null` until charged). All four are optional, in the types and at
  runtime: an API release without fee disclosure omits them, so treat an
  absent value as "not disclosed", never as zero.
- `effectivePrice` on quotes is documented with its unit: atomic USDC per
  WAD token unit, so 0.42 USDC per token reads as about `4.2e-13`. The
  testing fixtures `DEFAULT_QUOTE_BUY` and `DEFAULT_QUOTE_SELL` now carry
  values in that unit (they held 0.421 and 0.42, which the API never
  produces).
- README: a units section. `trades.create` takes `amount` as a USDC decimal
  string; balances, withdrawals, quotes and webhooks use atomic units.
- `markets.list()` takes `category`, `subcategory` and `chain` (`solana` or
  `evm`), and `MarketResource` declares the `category`, `subcategory` and
  `chain` the API serves from version 2026-08-19.
- **Partner webhooks.** `WebhookEventSchema` and `webhooks.constructEvent`
  parse the eight account, withdrawal and payout events a partner
  organisation receives: `account.active`, `account.provisioning_failed`,
  `account.destination_changed`, `account.released`, `withdrawal.submitted`,
  `withdrawal.completed`, `withdrawal.failed` and `payout.completed`. Until
  now each of these verified and then threw `KashValidationError`. Their
  payload schemas and types are exported from the new `@kashdao/sdk/webhooks`
  subpath (`AccountActivePayloadSchema`, `WithdrawalFailedPayload` and so on),
  with `PartnerDestinationSchema`, `PartnerDestinationNetworkSchema`,
  `PartnerAccountFailureReasonSchema` and `WithdrawalFailureCodeSchema`. The
  root entry does not re-export them. Partner timestamps accept a UTC offset
  as well as `Z`, as the server does. A withdrawal payload's
  `deliveredAmountAtomic` is what was measured to arrive, `null` until then,
  on a failed or cancelled withdrawal and always to Arc, where
  `minimumDeliveredAtomic` is the least the bridge quote guarantees.
- `TradeRejectedPayloadSchema` and `TradeRejectedPayload` are exported from
  `@kashdao/sdk/webhooks`. The `trade.rejected` event already parsed; its
  payload type was not reachable.

### Changed

- **Breaking: the SDK now depends on zod 4** (`zod ^4.6.6`, was
  `^3.25.76`). Every zod below 4.6.6 is affected by GHSA-mrhx-c7xc-m3w5
  (high: memory exhaustion while validating oversized constrained
  collections), and the SDK validates every response it receives. What a
  partner sees change:
  - **Exported schemas are zod 4 schemas** (`TradeResourceSchema`,
    `WebhookEventSchema`, the partner schemas and the rest). Composing them
    into a schema built with a zod 3 `z` (`z.object({ trade:
TradeResourceSchema })`), or passing them to a zod 3 tool such as
    `zod-to-json-schema`, no longer works. Migration: depend on
    `zod@^4.6.6` yourself so your package manager installs one copy, build
    around the schemas with that `z`, and use zod 4's `z.toJSONSchema` for
    JSON Schema.
  - **Schema API details:** a refined body (`UpdatePartnerAccountBodySchema`)
    is a `ZodObject` (read `.shape` directly; zod 3's `.innerType()` is
    gone); `MetaSchema` is a loose object (`z.looseObject`). Ids are still
    accepted in the same 8-4-4-4-12 hex form as before.
  - **Validation issues read differently.** `KashValidationError.issues`
    and `KashConfigurationError.issues` carry zod 4's issue codes and
    messages: a bad format is `invalid_format` (was `invalid_string`), a
    value outside a closed set is `invalid_value` (was
    `invalid_enum_value`), and messages read like `Invalid input: expected
number, received string`. Paths are unchanged (`issues[].path` is still
    a dot-joined string on validation errors and an array of strings and
    numbers on configuration errors). Branch on `err.code`
    (`VALIDATION_FAILED`, `SDK_VALIDATION`) and `issues[].path`, not on the
    issue message.
  - **Bundle size.** The SDK's own code is unchanged in size (13.8 kB
    brotli, zod excluded), but zod 4's classic API does not tree-shake as
    zod 3's did: bundled with its zod, the main entry measured 26.3 kB
    brotli on zod 3 and 88.6 kB on zod 4. Server-side Node users are
    unaffected; browser and edge bundles grow accordingly.
- **The `@kashdao/sdk/webhooks` bundle budget rose from 2 kB to 5 kB.** The
  entry now loads the shared schema entry, `@kashdao/sdk/schemas`, so both
  hand out the same schema objects; it measures 3.56 kB brotli, zod excluded.
- **Breaking: every response and webhook value set is open**, not only the
  new partner ones: `TradeStatus`, the trade, prediction, trace and
  trade-webhook `side`, `MarketStatus` (market and quote),
  `MarketResolutionState`, `MarketNotTradeableReason`, `MarketChainFamily`,
  `resolution.settlementStatus`, `RedemptionKind`, the `webhookDelivery` and
  webhook event `status`, and the health `status`. A value the API adds
  parses and is kept, and a trade in an unknown status is never terminal for
  `waitForCompletion` and matches no type guard. This breaks in two ways:
  - **Types:** each type is the known members plus `string`. Assigning one
    to a closed union (for example a trade's `side` to `TradeSide`), or an
    exhaustive `switch` with no `default`, no longer compiles.
  - **Runtime:** `TradeStatusSchema`, `MarketStatusSchema`,
    `MarketResolutionStateSchema`, `MarketNotTradeableReasonSchema` and
    `RedemptionKindSchema`, exported as Zod enums in 0.3.x, are now open
    string schemas. They keep `.options` (the known values, in the same
    order), but lose `.enum`, `.Enum`, `.Values`, `.extract()` and
    `.exclude()`, so `TradeStatusSchema.enum.completed` throws a
    `TypeError` in JavaScript; and their `.parse()` / `.safeParse()` now
    accept any non-empty string, so code that validated its own stored
    values with them no longer rejects an unknown one.
  - **Migration:** compare with the string literal (`status === 'completed'`)
    or read the known list from `.options`; for strict validation build a
    closed enum from it, `z.enum(TradeStatusSchema.options)`, which accepts
    exactly the values this SDK version knows.

  Request values stay closed (`TradeSideSchema`, `QuoteActionSchema`, the
  `markets.list` filters), as do a quote's `action` and `units`, webhook
  `type` literals and each webhook's per-type `status`.

- `kash.traces.get()` no longer fails when the API adds a field to a trace
  event or to `retention`: `TraceEventDataSchema` and `TraceRetentionSchema`
  strip unknown fields like every other response schema.
- **Breaking for a caller who set `Kash-Account` through `headers`:** it is
  now an SDK-managed header, dropped from the client-level and per-call
  `headers` and set only through the `account` option. A client-level
  value reached routes that refuse it, so pass `account` on each call
  instead.
- `WebhookEventType` and `WebhookEvent` gain the eight partner members. A
  `switch (event.type)` with an exhaustiveness check (`assertNever`) on the
  four trade types no longer compiles: add the partner cases, or a
  `default` branch if your key receives no partner webhooks.

### Fixed

- `trades.waitForCompletion` on a trade still `pending_confirmation` says
  what to do (confirm it with `trades.confirm`, then wait). Its code stays
  `TRADE_NOT_AWAITING_CONFIRMATION`, as published, though the trade IS
  awaiting confirmation; the JSDoc and README explain the name.
- A caller header spelled `x-kash-api-version` (any casing other than the
  SDK's own `X-Kash-Api-Version`) was sent alongside the SDK's API version
  pin rather than dropped: the reserved-header list named `kash-version`, a
  header the SDK never sends.
- A high-value trade whose first `202` was lost no longer comes back from
  `trades.create` without its `confirmation`. The API does not store the
  token for an `Idempotency-Key` replay, so when the SDK's retry gets a
  held trade (`pending_confirmation`) with no token, it sends the call once
  more with the same `clientRequestId` and a fresh key, and the API answers
  with a new token (the earlier one stops working). One extra request at
  most; nothing is placed twice.

## [0.3.2] — 2026-10-20

### Changed

- Documentation and comment wording. No API or behaviour changes.

## [0.3.1] — 2026-10-20

### Changed

- Documentation and wording updates in the README, SECURITY.md, code
  comments and examples. No API or behaviour changes.
- The client-side error message for an unsupported numeric `chainId` is
  shorter and clearer.

## [0.3.0] — 2026-10-20

### Added

- **`CreateTradeBody.ambassadorToken`** (optional): the Market Ambassadors
  share-link token, which the API uses to attribute the trade for
  revenue-share settlement. 1-128 characters of `[A-Za-z0-9_-]`, matching the
  API's own schema; an unknown or expired token leaves the trade unattributed
  rather than failing it. `AmbassadorTokenSchema` and `AmbassadorToken` are
  exported.

- **`MarketResource.tradeable` and `MarketResource.notTradeableReason`**, also
  on the quote's `QuoteMarketSummary`. `tradeable` says whether the API would
  accept a trade on the market right now, by the same rule that refuses one
  with `409 MARKET_NOT_TRADEABLE`; `notTradeableReason` is `null` when it is
  true, else `'resolved' | 'cancelled' | 'inactive' | 'frozen'`
  (`MarketNotTradeableReasonSchema`, `MarketNotTradeableReason`, exported).
  Use them instead of `status === 'ACTIVE'`: a market cancelled on chain or
  past its freeze deadline keeps `status: 'ACTIVE'`. Both are optional in the
  schema, so a response from an API deployment that predates them still
  parses; absent means "not stated", not "tradeable".
- **Conditional GETs, on by default.** The client remembers each GET
  response's `ETag` and sends it back as `If-None-Match`; a `304 Not Modified`
  resolves to the remembered value, re-validated against the schema and
  returned as a fresh object. No code change is needed to benefit. New config:
  `conditionalRequests` (default `true`) and `conditionalCacheMaxEntries`
  (default `256`, LRU). The `onResponse` hook gains `notModified`, and reports
  `status: 304` for a revalidated call. `If-None-Match` is now an SDK-managed
  header: a caller-supplied value is dropped, as for `Idempotency-Key`.
- **`portfolio.watchPositions(params?)`**: an async iterator that yields the
  positions once, then only when they change, backing off from
  `minIntervalMs` (5 s) to `maxIntervalMs` (60 s) while they do not.
  `WATCH_POSITIONS_DEFAULTS` and `WatchPositionsParams` are exported.
- `TraceResource.retention` (`TraceRetentionSchema`, `TraceRetention`):
  `{ windowDays, expired }`. The API now deletes trace events once they are
  90 to ~121 days old; `expired: true` means the trade predates the window, so
  an empty or short `events` array means the events are no longer retained.
  Optional in the schema so a response from an API deployment that predates
  the field still parses.

### Changed

- A `304` the SDK did not ask for now throws `KashValidationError` with code
  `SDK_UNEXPECTED_NOT_MODIFIED`. It previously surfaced as an unclassified
  HTTP error.

### Upgrading

- Clients that poll `portfolio.positions()` should upgrade: an unchanged poll
  becomes a body-less `304` that the API answers without running the
  positions query. Moving the loop to `watchPositions` also cuts the request
  count while nothing changes.

### Documentation

- The README and doc comments say the API's default version (used when no
  `X-Kash-Api-Version` is sent) is `2026-08-19`, the version this SDK pins;
  they previously named `2026-04-29`. No behaviour change: the SDK always
  sends `SDK_API_VERSION` unless `apiVersion` overrides it.
- Solana is the example chain throughout the README, the doc comments and the
  examples. Base (EVM) is sunset: no Base market is open. `chainRef` values
  such as `evm:8453` still parse, because historical Base trades and markets
  are still returned.
- `TradeResource.txHash` now carries the base58 signature of a `completed`
  Solana trade on API version `2026-08-19`, which this SDK pins. The API
  previously sent `null` there. The schema already accepted base58, so no
  code changes. On `2026-04-29` a Solana trade still reads `null`.

## [0.2.1] - 2026-10-02

**0.2.0 was tagged but never published to npm.** 0.2.1 is its first published
form: its source is the `sdk-v0.2.0` tag's apart from the version constant
(`SDK_VERSION`, and so `USER_AGENT`), so everything listed under
0.2.0 below — including its breaking changes and
[`MIGRATION-0.2.md`](./MIGRATION-0.2.md) — ships here. Upgrading from 0.1.x
means reading the 0.2.0 entry.

### Changed

- **Release gate: `size-limit` is the only bundle-size check.** The publish
  script also measured the unminified ESM entry with `gzip -9` against a
  24,576-byte cap, a legacy duplicate of the `size-limit` gate that refused
  0.2.0 although every entry was well inside its real cap. It is removed.
  `size-limit` measures each entry as a consumer's bundler ships it
  (minified, then brotli-compressed) against per-entry caps in
  `package.json#size-limit`: 24 KB for `@kashdao/sdk`, 8 KB for
  `@kashdao/sdk/testing`. No library code changed.

### Documentation

- README and CONTRIBUTING describe the `size-limit` caps and `pnpm size`
  instead of the retired raw-gzip figure.

## [0.2.0] - 2026-10-01

Solana is Kash's canonical chain from 2026-10-01. This release makes the SDK
see it by default. **Breaking** (a `0.x` minor) — read
[`MIGRATION-0.2.md`](./MIGRATION-0.2.md) before upgrading.

### Changed

- **BREAKING: `MarketResource.chainId` and `QuoteMarketSummary.chainId` are
  `number | undefined`** (required `number` through 0.1.5). Under
  `2026-08-19` a Solana market or quote omits the key and names its chain with
  `chainRef`. Under strict TypeScript, reads that assumed a number stop
  compiling; that is the point — guard them or switch to `chainRef`.
- **BREAKING: `SDK_API_VERSION` is now `2026-08-19`** (was `2026-04-29`).
  Every request pins the newer version unless you pass `apiVersion`. Under it,
  `markets.list()` includes Solana markets, `markets.get()` and the quotes
  endpoints serve them instead of answering `400 CHAIN_NOT_SUPPORTED`, every
  market, quote and trade carries `chainRef`, and **`chainId` is absent on a
  Solana market or quote**. Code that reads `market.chainId` unconditionally
  must switch to `chainRef`.
- `@kashdao/sdk/testing` defaults now describe a Solana mainnet market in the
  `2026-08-19` shape: `DEFAULT_MARKET` and the quote fixtures carry
  `chainRef: 'solana:mainnet-beta'` and a base58 `contractAddress` and no
  `chainId`; `DEFAULT_TRADE` carries `chainRef`; `DEFAULT_COMPLETED_TRADE`
  has a `null` `txHash`; `DEFAULT_PORTFOLIO_SUMMARY` holds a base58 wallet.
  Tests asserting on the old Base values need updating.

### Added

- **`kash.redemptions.create({ marketId, outcomeIndex })`** — redeem a settled
  position (`POST /v1/redemptions`), on Solana or Base. Returns the redemption
  resource plus `idempotent`. Exports `RedemptionsClient`,
  `CreateRedemptionBodySchema`, `CreateRedemptionResponseSchema`,
  `RedemptionResourceSchema`, `RedemptionKindSchema` and their types; the mock
  client gains `redemptions.create` and `DEFAULT_REDEMPTION`.
- **Typed chain references**: `parseChainRef`, `tryParseChainRef`,
  `formatChainRef`, `SOLANA_CLUSTERS`, and the `ChainRef` / `SolanaCluster`
  types. Parses `solana:<cluster>` and `evm:<chainId>`, and accepts the CAIP-2
  `eip155:<chainId>` spelling as an alias. The wire fields stay plain strings,
  so an unfamiliar chain never fails a response.
- `MIGRATION-0.2.md`, shipped in the npm package.

### Documentation

- README rewritten Solana-first: live keys trade on Solana mainnet, test keys
  on Solana devnet, and Base is documented as supported while its pre-cutover
  markets resolve. New **Chains** and **Redemptions** sections.

## [0.1.5] - 2026-10-01

Solana-cutover hotfix. `SDK_API_VERSION` is unchanged (`2026-04-29`), so a
`^0.1.3` consumer picks this up with no code change. **Exported types are
unchanged for every field below except one** — `PredictionResource.logIndex`,
called out under _Changed_ because keeping it strict would make this release
reject real responses on the pinned version.

0.1.4 was prepared in the monorepo but never published to npm. Everything it
contained ships here, so this entry lists all of it.

### Fixed

- **A Solana `trade.completed` webhook no longer throws in your handler.**
  `TradeCompletedPayload.txHash` accepted only an EVM hash (`0x` + 64 hex) in
  0.1.3, so `WebhookEventSchema.parse` and `webhooks.constructEvent` rejected
  every Solana delivery, whose transaction id is a base58 signature. It now
  accepts either form. `TradeResource.txHash` accepts the same two forms.
  (The type is `string` either way.)
- **An unkeyed `POST` can no longer be duplicated by a retry.** In 0.1.3 a
  `trades.create()` without an `Idempotency-Key` or `clientRequestId` was
  retried up to `maxRetries` times on a transport error, and a reset after the
  server had accepted it placed a second real trade. Every `POST` without a
  caller-supplied key now gets one generated by the SDK, once per call and
  shared by all its retry attempts (`crypto.randomUUID()`, falling back to
  `crypto.getRandomValues()`). A key you pass always wins; `GET`s are
  unaffected. **When the runtime has no `crypto` source at all, that `POST` is
  sent once and not retried** (`maxRetries` is treated as 0 for it) rather than
  repeating an unprotected write. If you relied on retries in such a runtime,
  pass your own `idempotencyKey`.

### Added

- `chainRef` on the trade resource (`trades.create/get/list/confirm`), on every
  trade webhook payload, on `MarketResource` and on `QuoteMarketSummary` —
  `"evm:8453"`, `"solana:mainnet-beta"`. Optional everywhere. Webhooks carry it
  on every delivery whatever version your key pins; the resources carry it from
  API version `2026-08-19`.
- `MarketResource.resolution` — the dispute-window settlement state
  (`proposedOutcomeIndex`, `proposedAt`, `finalizableAt`, `settlementStatus`,
  `disputeOpen`), or `null` when the market has no pending proposal. Optional:
  an API deployment that predates it omits the key.
- `MarketResource.resolutionState` — the market's coarse resolution state
  (`resolving`, `proposed`, `settling`, `resolved`, `cancelled`), or `null`
  before expiry. It never says who is resolving the market. Optional. Its enum
  is exported as `MarketResolutionStateSchema` / `MarketResolutionState`.

### Changed

- **`PredictionResource.logIndex` is `number | null`** (was `number`). A log
  index is an EVM concept; for a Solana trade the API sends `null`. The
  predictions endpoint is not version-gated, so `markets.predictions()` on a
  Solana market returns these rows on `2026-04-29` too — and 0.1.3 throws
  `Response schema mismatch: data.0.logIndex: Expected number, received null`
  on them. Keeping the old type would keep that crash, so this is the one type
  change in a patch release. Handle `null` where you read `logIndex`.
- Runtime guard: `chainId` on markets, quotes and trace events now refuses
  internal chain identifiers that are not real EVM chain ids. The API no longer
  emits them on any version. The type is unchanged.

### Unchanged on purpose

- `MarketResource.chainId` and `QuoteMarketSummary.chainId` stay **required
  `number`**, as in 0.1.3. The pinned `2026-04-29` never serves a non-EVM market
  or quote (`/v1/markets` filters them out; `/v1/markets/{id}` and the quote
  endpoints answer `400 CHAIN_NOT_SUPPORTED`), so every response it sends
  carries one. Passing `apiVersion: '2026-08-19'` to a 0.1.x client makes Solana
  markets fail to parse; upgrade to 0.2.0 for that version.

### Documentation

- `PortfolioSummary.smartAccountAddress` may be a **base58 Solana wallet
  address**, not a `0x` smart account, for a user whose funds live on Solana.
- `TradeResource.txHash` is **`null` for every Solana trade**, on every API
  version, even once `completed`. Read the signature from the
  `trade.completed` webhook instead.

## [0.1.2] — 2026-07-29

### Added

- **`freezeAt` on the market resource.** `MarketResource` now carries
  `freezeAt`, the moment trading closes on a market. It is distinct from
  `expiresAt`, which is the on-chain resolve time — for a typical market
  `freezeAt` is 300 seconds earlier. Consumers that need the real
  last-tradable instant should read `freezeAt` and stop deriving it.

  The field is **optional**, not merely nullable: an API deployment that
  predates it omits the key entirely, so a client on this version keeps
  working against an older environment and simply sees `undefined`.
  Non-breaking — no action required.

## [0.1.1] — 2026-06-18

### Changed

- **Mainnet GA.** The production API (`api.kash.bot`) is live and
  `kash_live_*` keys are issued self-service under **Settings → API
  Keys** in the app. Documentation refreshed accordingly — removed the
  "staging release / email for a key / ships at v1.0" framing. No
  runtime change: the SDK already defaults to production and auto-routes
  `kash_live_*` → production, `kash_test_*` → staging by key prefix.

## [0.1.0] — 2026-05-20

Initial public release.

### Added

- **Resources** — fluent client for every public API surface:
  - `kash.markets` — `list()`, `get(id)`
  - `kash.quotes` — `buy(...)`, `sell(...)` (price simulation, no funds moved)
  - `kash.trades` — `create(...)`, `confirm(id, { token })`, `get(id)`,
    `waitForCompletion(id)`, `list(...)`
  - `kash.portfolio` — `get()`, `positions()`
  - `kash.account` — `usage()`
  - `kash.webhooks` — `list(...)`, `redeliver(eventId)`, `rotateSecret()`,
    `verifySignature(...)`
  - `kash.traces` — `get(correlationId)` for end-to-end request tracing
  - `kash.healthCheck()` — non-throwing API liveness probe
- **Auto-routing** — a `kash_test_*` API key targets staging
  (`api-staging.kash.bot`); a `kash_live_*` key targets production
  (`api.kash.bot`). Explicit `baseUrl` or `KASH_BASE_URL` always wins.
- **Typed errors** — `KashAuthenticationError`, `KashValidationError`,
  `KashRateLimitError`, `KashServerError`, `KashNetworkError`,
  `KashTimeoutError`, `KashAbortedError`, `KashConflictError`,
  `KashNotFoundError`, `KashConfigurationError`. Each carries `code`,
  `statusCode`, `requestId` where available; `KashError` is the common
  base for `instanceof` checks.
- **Production-grade retries** — exponential backoff with jitter on
  429 / 5xx / network / timeout. Honors server-supplied `Retry-After`
  with a configurable cap. Tunable via `maxRetries`,
  `retryBaseDelayMs`, `retryMaxDelayMs`, `maxRetryAfterMs`.
- **Idempotency** — pass `idempotencyKey` to `trades.create()` to make
  it safe to retry. Replays return the cached response.
- **Observability hooks** — `onRequest`, `onResponse`, `onRetry`,
  `onError` for tracing / metrics. No mutation; logging only.
- **Webhook signature verification** — `kash.webhooks.verifySignature(...)`
  reconstructs the Stripe-style `t=<ms>,v1=<hex-hmac>` header against
  the raw body using the customer's webhook secret. Tolerates multiple
  `v1=` entries (7-day rotation overlap window).
- **`@kashdao/sdk/testing`** — mock client + builders for integration
  tests; no real HTTP calls.
- **`Page<T>`** iterator — webhooks and trades listing returns a
  page-aware iterator with `.cursor`, `.hasMore`, and `for await`
  support.
- **Native fetch** — zero deps beyond Zod. Works in Node 22+, Bun,
  Deno, Cloudflare Workers, Vercel Edge.
- **Full TypeScript types + JSDoc** on every public symbol; `tsdoc`
  comments render in IDEs.

### Server-side behavior (no SDK code changes; documented for awareness)

- The public API now returns `503 RATE_LIMIT_UNAVAILABLE` when the
  rate-limit service is momentarily unreachable
  AND the per-task circuit breaker is still closed. SDK consumers
  see this as a regular `KashServerError` with `err.code ===
'RATE_LIMIT_UNAVAILABLE'`, `err.statusCode === 503`, and
  `err.retryAfterSeconds === 1`. The default retry policy
  (`maxRetries: 3`, honours `Retry-After`) auto-retries these so
  most transient blips are invisible to application code.
  Distinct from `RATE_LIMIT_EXCEEDED` (429, you went over your
  quota) and `DEPENDENCY_UNAVAILABLE` (503, sustained infra
  outage). Consumers building dashboards / metrics that want to
  count rate-limit-subsystem failures separately can branch on
  `err.code === 'RATE_LIMIT_UNAVAILABLE'`. See
  https://docs.kash.bot/developer-docs/api-errors/RATE_LIMIT_UNAVAILABLE
  for the full contract.
