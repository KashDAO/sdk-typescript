/**
 * The feed endpoints: `/v1/feed`, its following, discovery and new-accounts
 * feeds, `/v1/users/{userId}/activity` and `/v1/bookmarks`.
 */

import { z } from 'zod';

import { openEnum } from './_open-enum.js';
import { MetaSchema, PaginationSchema } from './envelope.js';
import { SocialPersonSchema } from './follows.js';
import { TRADE_SIDES } from './trade.js';

export const FeedMarketSchema = z.object({
  id: z.guid(),
  title: z.string().nullable(),
  imageUrl: z.string().nullable(),
});

const tradeFields = {
  id: z.string(),
  type: openEnum(TRADE_SIDES),
  timestamp: z.iso.datetime(),
  market: FeedMarketSchema,
  outcome: z.object({
    index: z.number().int().nonnegative(),
    label: z.string().nullable(),
    imageUrl: z.string().nullable(),
    /** The chance the market gives this outcome now, 0 to 1. */
    impliedChance: z.number().nullable(),
  }),
  /** What a buy cost or a sell returned, in USDC atomic units (6 decimals). */
  amountAtomic: z.string().nullable(),
};

/** One trade on a person's public profile. What it made or lost is not shown. */
export const ActivityTradeSchema = z.object({
  ...tradeFields,
  /** The chance the market gave this outcome once the trade was made, 0 to 1. */
  probability: z.number(),
});
export type ActivityTrade = z.infer<typeof ActivityTradeSchema>;

/** One trade in a feed, with who made it. */
export const FeedTradeSchema = z.object({
  ...tradeFields,
  /** What a sell made, in USDC atomic units; `null` on a buy. */
  pnlAtomic: z.string().nullable(),
  /** The price the trade was executed at, 0 to 1. */
  price: z.number(),
  trader: SocialPersonSchema,
  /** The public X post that placed the trade, when exactly one did. */
  post: z.object({ url: z.string().nullable(), text: z.string().nullable() }).nullable(),
});
export type FeedTrade = z.infer<typeof FeedTradeSchema>;

/** One entry of the discovery feed: a leaderboard move or a large win. */
export const DiscoveryEntrySchema = z.object({
  id: z.string(),
  action: openEnum([
    'leaderboard_overtake',
    'leaderboard_entered_top_10',
    'leaderboard_left_top_10',
    'positive_pnl',
    'resolved_market_top_winner',
  ]),
  timestamp: z.iso.datetime(),
  actor: SocialPersonSchema,
  previousRank: z.number().int().positive().nullable(),
  currentRank: z.number().int().positive().nullable(),
  /** Who the actor passed on the leaderboard, when it is known. */
  overtaken: SocialPersonSchema.nullable(),
  pnlAtomic: z.string().nullable(),
  market: FeedMarketSchema.nullable(),
  outcome: z
    .object({ index: z.number().int().nonnegative(), label: z.string().nullable() })
    .nullable(),
});
export type DiscoveryEntry = z.infer<typeof DiscoveryEntrySchema>;

export const NewAccountSchema = z.object({
  person: SocialPersonSchema,
  joinedAt: z.iso.datetime(),
});
export type NewAccount = z.infer<typeof NewAccountSchema>;

export const MarketBookmarkSchema = z.object({
  marketId: z.guid(),
  bookmarkedAt: z.iso.datetime(),
});
export type MarketBookmark = z.infer<typeof MarketBookmarkSchema>;

const page = <T extends z.ZodType>(
  row: T
): z.ZodObject<{
  data: z.ZodArray<T>;
  pagination: typeof PaginationSchema;
  _meta: typeof MetaSchema;
}> => z.object({ data: z.array(row), pagination: PaginationSchema, _meta: MetaSchema });

export const FeedTradesResponseSchema = page(FeedTradeSchema);
export const ActivityResponseSchema = page(ActivityTradeSchema);
export const DiscoveryFeedResponseSchema = page(DiscoveryEntrySchema);
export const NewAccountsResponseSchema = page(NewAccountSchema);
export const BookmarksResponseSchema = page(MarketBookmarkSchema);

export const BookmarkChangeSchema = z.object({
  added: z.array(z.guid()),
  removed: z.array(z.guid()),
});
export type BookmarkChange = z.infer<typeof BookmarkChangeSchema>;
export const BookmarkChangeResponseSchema = z.object({
  data: BookmarkChangeSchema,
  _meta: MetaSchema,
});
