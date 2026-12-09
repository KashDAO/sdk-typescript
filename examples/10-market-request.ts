/**
 * Quote, submit and follow a drafted market (preview).
 *
 * Reads the price of the market request a conversation drafted, submits it
 * at the price shown, and waits until review has decided. The routes answer
 * `503 ROUTE_DISABLED` (`KashMaintenanceError`) until the market creation
 * API launches.
 *
 * The user pays the seed, less any part Kash covers. Passing the quoted
 * figures back means the submit is refused rather than charging more than
 * the user saw. The `Idempotency-Key` derived from a job id makes a retry of
 * the whole script return the stored answer instead of submitting twice.
 *
 * Requires `markets:write`. A partner key also passes `{ account }`.
 *
 * Run with:
 *   KASH_API_KEY=kash_test_… MARKET_REQUEST_ID=… node --experimental-strip-types examples/10-market-request.ts
 */

import { KashClient } from '@kashdao/sdk';
import { isMarketRequestSubmitBlocked } from '@kashdao/sdk/market-requests';

const apiKey = process.env['KASH_API_KEY'];
const requestId = process.env['MARKET_REQUEST_ID'];
if (!apiKey) throw new Error('KASH_API_KEY not set');
if (!requestId) throw new Error('MARKET_REQUEST_ID not set: the conversation state carries it');

const kash = new KashClient({ apiKey });
const jobId = 'calgary-snow-2026-12';

const quote = await kash.marketRequests.quote(requestId);
// sponsorship and affordability are null only when the request cannot be submitted.
console.log('seed:', quote.seedAtomic, 'Kash covers:', quote.sponsorship?.sponsoredAtomic);
console.log(
  'you pay:',
  quote.sponsorship?.youPayAtomic,
  'affordable:',
  quote.affordability?.affordable
);
console.log('launch:', quote.launch?.mode ?? 'unknown just now', quote.launch?.poster ?? '');

if (!quote.submittable || quote.sponsorship === null) {
  for (const blocker of quote.blockers)
    console.log(`blocked (${blocker.field}): ${blocker.message}`);
} else {
  try {
    const { submission, idempotentReplay } = await kash.marketRequests.submit(
      requestId,
      {
        expectedSponsoredAtomic: quote.sponsorship.sponsoredAtomic,
        expectedYouPayAtomic: quote.sponsorship.youPayAtomic,
      },
      { idempotencyKey: `${jobId}:submit` }
    );
    console.log('submitted, generation', submission.generation, idempotentReplay ? '(replay)' : '');

    const request = await kash.marketRequests.waitForStatus(requestId, {
      onStatus: (r) => console.log('status:', r.status, r.parkReason ?? ''),
    });
    if (request.status === 'live') console.log('live market:', request.market?.id);
    else if (request.status === 'changes_requested') console.log('review:', request.review);
    else console.log('ended:', request.status, request.failure ?? '');
  } catch (err) {
    if (isMarketRequestSubmitBlocked(err)) {
      for (const b of err.extensions.blockers) console.log(`blocked (${b.field}): ${b.message}`);
    } else {
      throw err;
    }
  }
}
