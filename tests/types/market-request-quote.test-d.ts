/**
 * Static type assertions for `MarketRequestQuote`, the union discriminated
 * by `submittable`: a submittable quote always carries its price
 * (`sponsorship`) and its `affordability`, so "submittable with no price"
 * is not a value of the type.
 *
 * Mutation: make the `true` variant's `sponsorship` or `affordability`
 * nullable in `src/schemas/market-request.ts` -> every assertion on the
 * submittable variant below fails to compile.
 */

import { describe, expectTypeOf, it } from 'vitest';

import type {
  MarketRequestAffordability,
  MarketRequestQuote,
  MarketRequestSponsorship,
} from '../../src/market-requests.js';

type SubmittableQuote = Extract<MarketRequestQuote, { submittable: true }>;
type UnsubmittableQuote = Extract<MarketRequestQuote, { submittable: false }>;

describe('MarketRequestQuote', () => {
  it('is discriminated by submittable: exactly the two variants', () => {
    expectTypeOf<MarketRequestQuote['submittable']>().toEqualTypeOf<boolean>();
    expectTypeOf<SubmittableQuote>().not.toBeNever();
    expectTypeOf<UnsubmittableQuote>().not.toBeNever();
    expectTypeOf<SubmittableQuote | UnsubmittableQuote>().toEqualTypeOf<MarketRequestQuote>();
  });

  it('a submittable quote always carries its price and affordability', () => {
    expectTypeOf<SubmittableQuote['sponsorship']>().toEqualTypeOf<MarketRequestSponsorship>();
    expectTypeOf<SubmittableQuote['affordability']>().toEqualTypeOf<MarketRequestAffordability>();
  });

  it('"submittable with no price" is not a value of the type', () => {
    type WithoutPrice = Omit<SubmittableQuote, 'sponsorship'> & { sponsorship: null };
    type WithoutAffordability = Omit<SubmittableQuote, 'affordability'> & {
      affordability: null;
    };
    expectTypeOf<WithoutPrice>().not.toExtend<MarketRequestQuote>();
    expectTypeOf<WithoutAffordability>().not.toExtend<MarketRequestQuote>();
    // Control: the same nulls are a value once the quote is not submittable.
    expectTypeOf<
      Omit<SubmittableQuote, 'submittable' | 'sponsorship' | 'affordability'> & {
        submittable: false;
        sponsorship: null;
        affordability: null;
      }
    >().toExtend<MarketRequestQuote>();
  });

  it('narrowing on submittable gives the price without a null check', () => {
    expectTypeOf((quote: MarketRequestQuote) =>
      quote.submittable ? quote.sponsorship.youPayAtomic : null
    ).returns.toEqualTypeOf<string | null>();
  });

  it('a quote that is not submittable may carry no price (nothing judged)', () => {
    expectTypeOf<
      UnsubmittableQuote['sponsorship']
    >().toEqualTypeOf<MarketRequestSponsorship | null>();
    expectTypeOf<
      UnsubmittableQuote['affordability']
    >().toEqualTypeOf<MarketRequestAffordability | null>();
  });
});
