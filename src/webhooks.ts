/**
 * `@kashdao/sdk/webhooks`: the payload schemas and types of the partner
 * webhooks, of `trade.rejected` and of `position.claimable`, and the payload
 * types of `security.event` and of the social webhooks.
 *
 * `kash.webhooks.constructEvent` (root entry) already parses every event into
 * the typed `WebhookEvent` union, so most integrations need nothing from here.
 * Import from this subpath when you validate or type one payload on its own,
 * for example in a queue consumer that receives the payload without its
 * envelope. The schemas are re-exported from `@kashdao/sdk/schemas`, and the
 * `position.claimable` one from `@kashdao/sdk/claimable` (the build keeps both
 * imports external), so each is the same object from either entry; the trade
 * payload types stay on the root entry. `security.event` and the
 * social webhooks are typed here; their schemas are part of `WebhookEventSchema`, which `constructEvent` parses with.
 *
 * @module @kashdao/sdk/webhooks
 */

export {
  AccountActivePayloadSchema,
  AccountDestinationChangedPayloadSchema,
  AccountProvisioningFailedPayloadSchema,
  AccountReleasedPayloadSchema,
  PartnerAccountFailureReasonSchema,
  PartnerDestinationNetworkSchema,
  PartnerDestinationSchema,
  PayoutCompletedPayloadSchema,
  TradeRejectedPayloadSchema,
  WithdrawalCompletedPayloadSchema,
  WithdrawalFailedPayloadSchema,
  WithdrawalFailedStatusSchema,
  WithdrawalFailureCodeSchema,
  WithdrawalSubmittedPayloadSchema,
} from './schemas/index.js';
export type {
  AccountActivePayload,
  AccountDestinationChangedPayload,
  AccountProvisioningFailedPayload,
  AccountReleasedPayload,
  ChatReplyReceivedPayload,
  DmMessageReceivedPayload,
  NotificationCreatedPayload,
  PartnerAccountFailureReason,
  PartnerDestination,
  PartnerDestinationNetwork,
  PayoutCompletedPayload,
  SecurityEventAction,
  SecurityEventPayload,
  TradeRejectedPayload,
  TransferReceivedPayload,
  WithdrawalCompletedPayload,
  WithdrawalFailedPayload,
  WithdrawalFailedStatus,
  WithdrawalFailureCode,
  WithdrawalSubmittedPayload,
} from './schemas/webhook-event.js';
export { PositionClaimablePayloadSchema, type PositionClaimablePayload } from './claimable.js';
