/**
 * The problem codes the SDK names, and the type of `KashError.code`.
 */

/**
 * Problem codes a caller is expected to branch on, by name. Compare
 * `err.code` against these instead of a string literal so a typo fails to
 * compile:
 *
 * ```ts
 * if (err instanceof KashConflictError && err.code === KASH_ERROR_CODE.WITHDRAWALS_HELD) {
 *   retryAt(Date.now() + (err.retryAfterSeconds ?? 0) * 1000);
 * }
 * ```
 *
 * Every code the API returns from a generally available route is named here
 * (the codes of the competition routes, which are not generally available,
 * are not). A contract test inside the Kash monorepo pins this against the
 * API's catalogue in both directions at every release. `err.code` still stays
 * open ({@link KashErrorCode}): a newer API can add a code before the SDK
 * names it, and the SDK's own transport codes share the field.
 */
export const KASH_ERROR_CODE = Object.freeze({
  /** 401: the key was revoked. Issue a new one. */
  API_KEY_REVOKED: 'API_KEY_REVOKED',
  /** 401: no `X-API-Key` header was sent on a route that needs one. */
  API_KEY_MISSING: 'API_KEY_MISSING',
  /** 401: the `X-API-Key` header is not shaped like a Kash key (`kash_live_` or `kash_test_` and 32 characters). */
  API_KEY_MALFORMED: 'API_KEY_MALFORMED',
  /** 401: the key is well formed but Kash holds no such key. */
  API_KEY_INVALID: 'API_KEY_INVALID',
  /** 401: the key reached its expiry time. Issue a new one. */
  API_KEY_EXPIRED: 'API_KEY_EXPIRED',
  /** 401: `X-Kash-Signature` was sent and did not verify against the request. */
  REQUEST_SIGNATURE_INVALID: 'REQUEST_SIGNATURE_INVALID',
  /** 403: the account the key belongs to is inactive. Contact Kash support; the key works again once it is active. */
  ORGANIZATION_INACTIVE: 'ORGANIZATION_INACTIVE',
  /** 403: the key lacks the scope; a user key on a partner route is also refused this way. */
  INSUFFICIENT_SCOPE: 'INSUFFICIENT_SCOPE',
  /** 403: the request's IP is not in the key's allowlist. */
  IP_NOT_ALLOWED: 'IP_NOT_ALLOWED',
  /** 403: a partner key without a specific IP allowlist, or a test key, in production. */
  PARTNER_KEY_REQUIRES_IP_ALLOWLIST: 'PARTNER_KEY_REQUIRES_IP_ALLOWLIST',
  /** 400: the request failed validation; `KashValidationError.issues` says where. */
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  /** 400: the `Idempotency-Key` is longer than 255 characters (also checked client-side). */
  IDEMPOTENCY_KEY_TOO_LONG: 'IDEMPOTENCY_KEY_TOO_LONG',
  /** 400: the `Idempotency-Key` has a character outside `[A-Za-z0-9_\-:.]` (also checked client-side). */
  IDEMPOTENCY_KEY_FORMAT_INVALID: 'IDEMPOTENCY_KEY_FORMAT_INVALID',
  /** 400: `account` was sent on a call that acts for no account, or with a user key. */
  ACCOUNT_HEADER_NOT_ALLOWED: 'ACCOUNT_HEADER_NOT_ALLOWED',
  /** 400: a partner key called an account-scoped route without `account`. */
  ACCOUNT_HEADER_REQUIRED: 'ACCOUNT_HEADER_REQUIRED',
  /** 404: the account is unknown, another partner's, or released. */
  ACCOUNT_NOT_FOUND: 'ACCOUNT_NOT_FOUND',
  /** 409: the account is not `active` (still provisioning, suspended, or failed); `detail` names the status. */
  ACCOUNT_NOT_ACTIVE: 'ACCOUNT_NOT_ACTIVE',
  /** 409: a release was refused because the account still holds funds or work in flight. */
  RELEASE_REQUIRES_EMPTY_ACCOUNT: 'RELEASE_REQUIRES_EMPTY_ACCOUNT',
  /** 422: the destination network is not one Kash withdraws to here. */
  DESTINATION_NOT_SUPPORTED: 'DESTINATION_NOT_SUPPORTED',
  /** 400: the amount is below the network's minimum or its fee; `detail` names the figure. */
  WITHDRAWAL_BELOW_MINIMUM: 'WITHDRAWAL_BELOW_MINIMUM',
  /** 409: withdrawals are held for 24 hours after a destination change; see `retryAfterSeconds`. */
  WITHDRAWALS_HELD: 'WITHDRAWALS_HELD',
  /** 422: the request stated a destination other than the account's registered one. */
  DESTINATION_MISMATCH: 'DESTINATION_MISMATCH',
  /** 422: Kash cannot send to this destination; which check refused it is not said. Register another. */
  RECIPIENT_NOT_ALLOWED: 'RECIPIENT_NOT_ALLOWED',
  /** 409: over the user's rolling 24-hour withdrawal limit; see `retryAfterSeconds`. */
  DAILY_LIMIT_EXCEEDED: 'DAILY_LIMIT_EXCEEDED',
  /** 422: withdrawals to the destination's network are paused. */
  WITHDRAWAL_NETWORK_DISABLED: 'WITHDRAWAL_NETWORK_DISABLED',
  /** 409: the available balance does not cover the amount. */
  INSUFFICIENT_BALANCE: 'INSUFFICIENT_BALANCE',
  /** 403: withdrawals, or withdrawals to this network, are open to early-access accounts only. */
  WITHDRAWAL_EARLY_ACCESS_REQUIRED: 'WITHDRAWAL_EARLY_ACCESS_REQUIRED',
  /** 409: the account has no wallet to send a withdrawal from yet. */
  WITHDRAWAL_WALLET_UNAVAILABLE: 'WITHDRAWAL_WALLET_UNAVAILABLE',
  /** 409: the `Idempotency-Key` was already used with a different request. */
  IDEMPOTENCY_KEY_CONFLICT: 'IDEMPOTENCY_KEY_CONFLICT',
  /**
   * 409: an earlier request with this `Idempotency-Key` is still running
   * (typically a retry after a timeout). Nothing was refused, and the earlier
   * request may still complete. The SDK retries it itself while the API's
   * claim on the key is safely held; when it reaches you, read the
   * withdrawal's state in `withdrawals.list`, then retry with the SAME key
   * if it did not happen. Never use a new key: that could act twice. For a
   * trade, call `trades.create` again with the same body and the error's
   * `clientRequestId`: the API returns the trade if it was recorded and
   * places it if it was not.
   */
  IDEMPOTENCY_REQUEST_IN_PROGRESS: 'IDEMPOTENCY_REQUEST_IN_PROGRESS',
  /**
   * 409: the `clientRequestId` already names a trade with a different body.
   * With an unchanged body, a concurrent attempt recorded the trade a moment
   * ago: call again to receive it. The SDK does that itself, once, for an id
   * it generated.
   */
  CLIENT_REQUEST_ID_CONFLICT: 'CLIENT_REQUEST_ID_CONFLICT',
  /** 410: the key is past the API's retention window; send the request with a new key. */
  IDEMPOTENCY_KEY_EXPIRED: 'IDEMPOTENCY_KEY_EXPIRED',
  /**
   * 422: the market conversation message breaks Kash's market content rules.
   * `extensions.reason` names the rule (narrow with `isMarketContentRefusal`)
   * and the message is the server's `detail`, written to show the user.
   * Sending the same text again is refused again.
   */
  MARKET_CONTENT_REFUSED: 'MARKET_CONTENT_REFUSED',
  /**
   * 429: the user or the key has used today's market conversation allowance;
   * `retryAfterSeconds` runs to 00:00 UTC, when it resets.
   */
  MARKET_CREATION_DAILY_LIMIT_REACHED: 'MARKET_CREATION_DAILY_LIMIT_REACHED',
  /** 404: the market conversation is unknown or not this caller's, the same for both by design. */
  MARKET_CONVERSATION_NOT_FOUND: 'MARKET_CONVERSATION_NOT_FOUND',
  /**
   * 409: the key no longer qualifies to write to the conversation (revoked or
   * expired since it was read). Send again with a live key of the same user.
   */
  MARKET_CONVERSATION_NOT_WRITABLE: 'MARKET_CONVERSATION_NOT_WRITABLE',
  /** 400: the account named itself as the person to message or block. */
  MESSAGE_RECIPIENT_INVALID: 'MESSAGE_RECIPIENT_INVALID',
  /** 404: no user has this id. */
  MESSAGE_RECIPIENT_NOT_FOUND: 'MESSAGE_RECIPIENT_NOT_FOUND',
  /** 403: the two accounts cannot message each other now. Never says why. */
  MESSAGING_UNAVAILABLE: 'MESSAGING_UNAVAILABLE',
  /** 503: Kash has stopped new direct messages for everyone. */
  MESSAGING_PAUSED: 'MESSAGING_PAUSED',
  /** 404: the conversation is unknown or not this account's, the same for both by design. */
  MESSAGE_CONVERSATION_NOT_FOUND: 'MESSAGE_CONVERSATION_NOT_FOUND',
  /** 404: the message is unknown or not this account's to see, the same for both by design. */
  MESSAGE_NOT_FOUND: 'MESSAGE_NOT_FOUND',
  /** 422: this link has no card to share through the API; `extensions.reason` says why. */
  MESSAGE_SHARE_REFUSED: 'MESSAGE_SHARE_REFUSED',
  /** 429: the account has started as many new conversations as it may in 24 hours. */
  MESSAGE_NEW_CONVERSATION_LIMIT_REACHED: 'MESSAGE_NEW_CONVERSATION_LIMIT_REACHED',
  /** 403: the action does not apply to this message; `extensions.reason` says why. */
  MESSAGE_ACTION_NOT_ALLOWED: 'MESSAGE_ACTION_NOT_ALLOWED',
  /** 404: the file is unknown or not this account's to see, the same for both by design. */
  MESSAGE_ATTACHMENT_NOT_FOUND: 'MESSAGE_ATTACHMENT_NOT_FOUND',
  /** 409: no file is waiting under this `uploadId`; send one to a new upload URL. */
  MESSAGE_PICTURE_NOT_UPLOADED: 'MESSAGE_PICTURE_NOT_UPLOADED',
  /** 422: the file cannot be sent as a picture; `extensions.reason` says why. */
  MESSAGE_PICTURE_REJECTED: 'MESSAGE_PICTURE_REJECTED',
  /** 409: no single open support ticket takes this message; `extensions.reason` says why. */
  MESSAGE_SUPPORT_TICKET_INVALID: 'MESSAGE_SUPPORT_TICKET_INVALID',
  /** 429: too many of the account's tickets wait to open. */
  MESSAGE_SUPPORT_TICKET_LIMIT_REACHED: 'MESSAGE_SUPPORT_TICKET_LIMIT_REACHED',
  /** 404: the ticket request is unknown or another account's, the same for both by design. */
  MESSAGE_SUPPORT_TICKET_REQUEST_NOT_FOUND: 'MESSAGE_SUPPORT_TICKET_REQUEST_NOT_FOUND',
  /** 404: the market request is unknown or not visible to this key, the same for both by design. */
  MARKET_REQUEST_NOT_FOUND: 'MARKET_REQUEST_NOT_FOUND',
  /** 422: the request cannot be submitted yet; `extensions.blockers` lists every blocker. */
  MARKET_REQUEST_SUBMIT_BLOCKED: 'MARKET_REQUEST_SUBMIT_BLOCKED',
  /** 409: the request changed during the submit; read it again (`extensions.reason`). */
  MARKET_REQUEST_CONFLICT: 'MARKET_REQUEST_CONFLICT',
  /** 409: the assistant has not marked the draft ready; continue the conversation. */
  MARKET_REQUEST_NOT_READY: 'MARKET_REQUEST_NOT_READY',
  /** 409: the partner account is not active, so its requests cannot be changed. */
  MARKET_REQUEST_NOT_WRITABLE: 'MARKET_REQUEST_NOT_WRITABLE',
  /** 409: the market's template cannot launch the draft; continue the conversation. */
  MARKET_REQUEST_TEMPLATE_REFUSED: 'MARKET_REQUEST_TEMPLATE_REFUSED',
  /** 409: custom announcement text awaits review; submit again once approved. */
  MARKET_REQUEST_ANNOUNCEMENT_REVIEW_REQUIRED: 'MARKET_REQUEST_ANNOUNCEMENT_REVIEW_REQUIRED',
  /** 409: a launch boost bought in the Kash app awaits the market; finish there. */
  MARKET_REQUEST_LAUNCH_BOOST_EXISTS: 'MARKET_REQUEST_LAUNCH_BOOST_EXISTS',
  /** 409: the request already has its announcement; submit with `launch` omitted or `auto`. */
  MARKET_REQUEST_LAUNCH_FIXED: 'MARKET_REQUEST_LAUNCH_FIXED',
  /** 409: only a draft, in-review or changes-requested request can be withdrawn (`requestStatus`). */
  MARKET_REQUEST_NOT_WITHDRAWABLE: 'MARKET_REQUEST_NOT_WITHDRAWABLE',
  /** 409: the request is for a chain the API does not launch markets on. */
  MARKET_REQUEST_CHAIN_UNSUPPORTED: 'MARKET_REQUEST_CHAIN_UNSUPPORTED',
  /** 422: the body names a launch option the API does not offer yet. */
  MARKET_REQUEST_LAUNCH_EXTRAS_UNAVAILABLE: 'MARKET_REQUEST_LAUNCH_EXTRAS_UNAVAILABLE',
  /** 409: the user has no Solana wallet yet; they sign in to the Kash app once. */
  CREATOR_WALLET_REQUIRED: 'CREATOR_WALLET_REQUIRED',
  /** 409: the launch announces from the user's X account and none is connected. */
  CREATOR_X_ACCOUNT_REQUIRED: 'CREATOR_X_ACCOUNT_REQUIRED',
  /**
   * 409: the agent account is still being created; `issueKey` waits it out.
   * Retry after `retryAfterSeconds` with the same `Idempotency-Key`.
   */
  ACCOUNT_PROVISIONING: 'ACCOUNT_PROVISIONING',
  /**
   * 409: the agent account could not be created and never will be. Do not
   * retry: contact Kash support with the sign-up id, never the account secret.
   */
  ACCOUNT_PROVISIONING_FAILED: 'ACCOUNT_PROVISIONING_FAILED',
  /** 404: no sign-up has that id and account secret; an unknown id and a wrong secret answer the same. */
  ACCOUNT_SIGNUP_NOT_FOUND: 'ACCOUNT_SIGNUP_NOT_FOUND',
  /** 403: API access for the account is suspended. Contact Kash support. */
  ACCOUNT_API_SUSPENDED: 'ACCOUNT_API_SUSPENDED',
  /** 400: `accountSecret` is not 43 base64url characters (also checked client-side). */
  ACCOUNT_SECRET_INVALID: 'ACCOUNT_SECRET_INVALID',
  /** 400: a rotation named the current account secret as the new one (also checked client-side). */
  ACCOUNT_SECRET_UNCHANGED: 'ACCOUNT_SECRET_UNCHANGED',
  /** 403: the account is waiting to be deleted, and every `kash.social` call is refused. Do not retry. */
  ACCOUNT_DELETION_LOCKED: 'ACCOUNT_DELETION_LOCKED',
  /** 404: no such chat room, or one the account may not read; the same answer for both. */
  CHAT_ROOM_NOT_AVAILABLE: 'CHAT_ROOM_NOT_AVAILABLE',
  /** 403: the account must join the room first: `kash.social.chat.join(roomId)`. */
  CHAT_ROOM_NOT_JOINED: 'CHAT_ROOM_NOT_JOINED',
  /** 403: the account may read this room and may not take part in it. Do not retry. */
  CHAT_POSTING_NOT_ALLOWED: 'CHAT_POSTING_NOT_ALLOWED',
  /** 404: no such chat message, a deleted one, or one in a room the account may not read. */
  CHAT_MESSAGE_NOT_FOUND: 'CHAT_MESSAGE_NOT_FOUND',
  /** 403: only a message's author edits or deletes it. */
  CHAT_MESSAGE_NOT_YOURS: 'CHAT_MESSAGE_NOT_YOURS',
  /** 422: the text contains language Kash does not allow. The same text is refused again. */
  CHAT_CONTENT_REFUSED: 'CHAT_CONTENT_REFUSED',
  /** 400: the display name breaks the rule for names; `extensions.reason` says which part. */
  DISPLAY_NAME_INVALID: 'DISPLAY_NAME_INVALID',
  /** 400: the display name is kept for Kash and its staff. */
  DISPLAY_NAME_RESERVED: 'DISPLAY_NAME_RESERVED',
  /** 403: bios are switched off on Kash. */
  PROFILE_BIO_DISABLED: 'PROFILE_BIO_DISABLED',
  /** 409: no file has arrived for this `uploadId`. */
  PROFILE_PICTURE_NOT_UPLOADED: 'PROFILE_PICTURE_NOT_UPLOADED',
  /** 422: the uploaded file cannot be used as a picture; `extensions.reason` says why. */
  PROFILE_PICTURE_REJECTED: 'PROFILE_PICTURE_REJECTED',
  /** 409: the account already follows this person, through the API or in the Kash app. */
  ALREADY_FOLLOWING: 'ALREADY_FOLLOWING',
  /** 400: an account cannot follow itself. */
  CANNOT_FOLLOW_SELF: 'CANNOT_FOLLOW_SELF',
  /** 404: the account does not follow this person. */
  NOT_FOLLOWING: 'NOT_FOLLOWING',
  /** 404: the account has no such notification. */
  NOTIFICATION_NOT_FOUND: 'NOTIFICATION_NOT_FOUND',
  /** 403: an API key may read this but not change it, or may not switch it off. */
  NOTIFICATION_PROTECTED: 'NOTIFICATION_PROTECTED',
  /** 409: the change names a competition moment while competitions are not open. */
  NOTIFICATION_PREFERENCE_UNAVAILABLE: 'NOTIFICATION_PREFERENCE_UNAVAILABLE',
  /**
   * 400: Kash will not deliver webhooks to the key's `webhookUrl` (not HTTPS,
   * holding a username or password, or a private, loopback or link-local
   * address). Nothing was issued.
   */
  WEBHOOK_URL_INVALID: 'WEBHOOK_URL_INVALID',
  /** 409: the account holds as many active keys as it may (5). Revoke one, or recover the account. */
  ACTIVE_KEY_LIMIT_REACHED: 'ACTIVE_KEY_LIMIT_REACHED',
  /** 429: Kash is not accepting new accounts right now; retry after `retryAfterSeconds`. */
  SIGNUP_CAPACITY_REACHED: 'SIGNUP_CAPACITY_REACHED',
  /** 403: Kash accounts cannot be created from the caller's location. */
  SIGNUP_LOCATION_REFUSED: 'SIGNUP_LOCATION_REFUSED',
  /**
   * 422: `termsVersion` is not the current Terms of Use version, which
   * `extensions.currentTermsVersion` names. Accepting it is the agent
   * operator's decision: the SDK never re-sends it for you.
   */
  TERMS_VERSION_MISMATCH: 'TERMS_VERSION_MISMATCH',
  /** 403: the request did not reach Kash through its edge. Call the documented API host. */
  EDGE_AUTHENTICATION_REQUIRED: 'EDGE_AUTHENTICATION_REQUIRED',
  /** 503: the rate limiter could not run, so the route refused; nothing was changed, so retry. */
  RATE_LIMIT_UNAVAILABLE: 'RATE_LIMIT_UNAVAILABLE',
  /** 429: a rate limit ran out; see `retryAfterSeconds`. */
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  /** 503: the route is switched off for now; `extensions.flag` names it. */
  ROUTE_DISABLED: 'ROUTE_DISABLED',
  /** 503: something Kash depends on could not be read; nothing was changed, so retry. */
  DEPENDENCY_UNAVAILABLE: 'DEPENDENCY_UNAVAILABLE',
  /**
   * 403: the request came from a country or region where Kash is not
   * available, judged by Kash's edge from where the request came from.
   * Nothing was read or changed, and retrying from the same location will
   * not help. When the edge's firewall answers, the body is
   * `application/json` and carries no `requestId`.
   */
  LOCATION_REFUSED: 'LOCATION_REFUSED',
  /** 410: the `X-Kash-Api-Version` the client sent is not a version the API serves. */
  API_VERSION_UNSUPPORTED: 'API_VERSION_UNSUPPORTED',
  /** 404: the resource (a trade, key, webhook event and so on) is unknown or not visible to this key. */
  RESOURCE_NOT_FOUND: 'RESOURCE_NOT_FOUND',
  /** 500: the API failed in a way it did not expect; the cause is recorded on Kash's side. Quote `requestId` to support. */
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  /** 504: the API's own request timeout fired; see `retryAfterSeconds`. */
  REQUEST_TIMEOUT: 'REQUEST_TIMEOUT',
  /** 404: the market id matches no market. */
  MARKET_NOT_FOUND: 'MARKET_NOT_FOUND',
  /** 409: the market does not accept trades now; `detail` names the reason. */
  MARKET_NOT_TRADEABLE: 'MARKET_NOT_TRADEABLE',
  /** 422: the market's contract could not price the quote. */
  MARKET_NOT_QUOTABLE: 'MARKET_NOT_QUOTABLE',
  /** 400: the request names a chain the API does not support for this read. */
  CHAIN_NOT_SUPPORTED: 'CHAIN_NOT_SUPPORTED',
  /** 400: `outcomeIndex` is negative or not below the market's outcome count. */
  OUTCOME_INDEX_INVALID: 'OUTCOME_INDEX_INVALID',
  /** 400: `amount` is above the platform's per-trade ceiling, whatever the key's own limits. */
  AMOUNT_TOO_LARGE: 'AMOUNT_TOO_LARGE',
  /** 409: the trade would pass one of the key's spending limits; `detail` names which. */
  SPENDING_LIMIT_EXCEEDED: 'SPENDING_LIMIT_EXCEEDED',
  /**
   * 422: a sell of an outcome the account holds nothing of, refused because
   * this key's last sell of it failed for that reason within the hour and no
   * buy of it has landed since. `detail` names the earlier trade.
   */
  NO_POSITION: 'NO_POSITION',
  /** 409: the account has no wallet set up yet, so trades cannot run on chain. */
  SMART_ACCOUNT_NOT_PROVISIONED: 'SMART_ACCOUNT_NOT_PROVISIONED',
  /** 409: the account's wallet has not given Kash permission to send its transactions; the user re-enables it in the Kash app. */
  WALLET_DELEGATION_NOT_ENABLED: 'WALLET_DELEGATION_NOT_ENABLED',
  /** 429: the account has as many trades in flight as it may; see `retryAfterSeconds`. */
  TRADE_IN_FLIGHT_LIMIT_EXCEEDED: 'TRADE_IN_FLIGHT_LIMIT_EXCEEDED',
  /** 503: trading is working through a backlog; nothing was placed, so retry after `retryAfterSeconds`. */
  TRADE_ADMISSION_BUSY: 'TRADE_ADMISSION_BUSY',
  /** 503: trading through the API is paused, for example during an incident; reads still work. See `retryAfterSeconds`. */
  API_TRADE_PROCESSING_HALTED: 'API_TRADE_PROCESSING_HALTED',
  /** 409: the trade is not awaiting confirmation, so it cannot be confirmed. */
  TRADE_NOT_AWAITING_CONFIRMATION: 'TRADE_NOT_AWAITING_CONFIRMATION',
  /** 409: the confirmation token does not match the trade. */
  CONFIRMATION_TOKEN_INVALID: 'CONFIRMATION_TOKEN_INVALID',
  /** 409: the confirmation token was already used; each token confirms once. */
  CONFIRMATION_TOKEN_USED: 'CONFIRMATION_TOKEN_USED',
  /** 409: the trade's confirmation window has closed. Place the trade again. */
  CONFIRMATION_EXPIRED: 'CONFIRMATION_EXPIRED',
  /** 409: the position is not claimable now. */
  POSITION_NOT_CLAIMABLE: 'POSITION_NOT_CLAIMABLE',
  /** 404: self-service redemption is off; resolved positions are paid out automatically. */
  REDEMPTIONS_NOT_ENABLED: 'REDEMPTIONS_NOT_ENABLED',
  /** 503: revenue-share claims cannot be taken yet; retry later. */
  REVENUE_SHARE_CLAIMS_NOT_READY: 'REVENUE_SHARE_CLAIMS_NOT_READY',
  /** 409: revenue-share claims are paused for everyone. */
  REVENUE_SHARE_CLAIMS_PAUSED: 'REVENUE_SHARE_CLAIMS_PAUSED',
  /** 409: there is no revenue share ready to claim and no open claim. */
  REVENUE_SHARE_NOTHING_CLAIMABLE: 'REVENUE_SHARE_NOTHING_CLAIMABLE',
  /** 422: the market has no resolution proposal that can be disputed; `detail` says which case. */
  MARKET_NOT_DISPUTABLE: 'MARKET_NOT_DISPUTABLE',
  /** 409: this user already disputed the market's current proposal. */
  DISPUTE_ALREADY_FILED: 'DISPUTE_ALREADY_FILED',
  /** 409: the disputes of the market's proposal have already been decided. */
  DISPUTE_DECIDED: 'DISPUTE_DECIDED',
  /** 409: the dispute window of the market's proposal has ended. */
  DISPUTE_WINDOW_CLOSED: 'DISPUTE_WINDOW_CLOSED',
  /** 409: the key has no webhook URL, so it has no webhook secret to rotate. */
  WEBHOOK_NOT_CONFIGURED: 'WEBHOOK_NOT_CONFIGURED',
  /** 429: the webhook secret was rotated less than 60 seconds ago; see `retryAfterSeconds`. */
  WEBHOOK_SECRET_ROTATION_COOLDOWN: 'WEBHOOK_SECRET_ROTATION_COOLDOWN',
  /** 429: the webhook event was already redelivered as many times as it may be. */
  WEBHOOK_REPLAY_LIMIT_REACHED: 'WEBHOOK_REPLAY_LIMIT_REACHED',
} as const);

/** A code named in {@link KASH_ERROR_CODE}. */
export type KnownKashErrorCode = (typeof KASH_ERROR_CODE)[keyof typeof KASH_ERROR_CODE];

/**
 * The type of `KashError.code`: a {@link KnownKashErrorCode}, or any other
 * string. Open on purpose: the API adds codes without an SDK release, and the
 * SDK's own transport codes (`SDK_TIMEOUT`, `SDK_NETWORK`, ...) share the
 * field. The known codes still autocomplete and narrow.
 */
export type KashErrorCode = KnownKashErrorCode | (string & {});
