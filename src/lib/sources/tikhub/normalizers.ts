// TikHub response items → CandidateMention. Ids match the API Direct connectors
// (tweet:<id>, video:<id>, media:<id>), so the same post collected through
// either provider is stored once. Shapes observed live on 2026-10-22.

import { excerpt, sum } from "../text.ts";
import type { CandidateMention } from "../types.ts";

const num = (v: unknown): number | undefined => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};

function engagementOf(fields: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(fields)) {
    const n = num(v);
    if (n !== undefined && n >= 0) out[k] = n;
  }
  return out;
}

const fromEpoch = (s: unknown): Date | null => {
  const n = num(s);
  if (!n || n <= 0) return null;
  const d = new Date(n * 1000);
  return Number.isNaN(d.getTime()) ? null : d;
};

// ------------------------------------------------------------------ X

export interface TikhubTweet {
  type?: string;
  tweet_id?: string;
  screen_name?: string;
  created_at?: string;
  text?: string;
  lang?: string;
  favorites?: number;
  retweets?: number;
  replies?: number;
  quotes?: number;
  bookmarks?: number;
  views?: string | number;
  conversation_id?: string;
  user_info?: { screen_name?: string; rest_id?: string; name?: string };
}

export function normalizeTikhubTweet(t: TikhubTweet): CandidateMention | null {
  if (t.type && t.type !== "tweet") return null;
  const id = t.tweet_id && /^\d{5,25}$/.test(t.tweet_id) ? t.tweet_id : null;
  const publishedAt = t.created_at ? new Date(t.created_at) : null;
  if (!id || !publishedAt || Number.isNaN(publishedAt.getTime())) return null;
  const handle = t.screen_name ?? t.user_info?.screen_name ?? null;
  const likes = num(t.favorites);
  const retweets = num(t.retweets);
  const replies = num(t.replies);
  const quotes = num(t.quotes);
  const isReply = Boolean(t.conversation_id && t.conversation_id !== id);
  return {
    externalId: `tweet:${id}`,
    sourceUrl: `https://x.com/${handle ?? "i/web"}/status/${id}`,
    authorExternalId: handle,
    authorDisplay: handle ? `@${handle}` : null,
    title: handle ? `@${handle} on X` : null,
    content: excerpt(t.text, 4000),
    language: t.lang ?? null,
    publishedAt,
    engagement: engagementOf({ likes, retweets, replies, quotes, bookmarks: t.bookmarks, views: t.views }),
    engagementScore: sum([likes, retweets, replies, quotes]),
    matchText: t.text ?? "",
    mentionType: isReply ? "reply" : "post",
    dataProvider: "tikhub",
  };
}

// ------------------------------------------------------------------ TikTok

export interface TikhubTiktokItem {
  aweme_info?: {
    aweme_id?: string;
    desc?: string;
    create_time?: number;
    region?: string;
    share_url?: string;
    is_ads?: boolean;
    author?: { unique_id?: string; uid?: string; nickname?: string };
    statistics?: { play_count?: number; digg_count?: number; comment_count?: number; share_count?: number; collect_count?: number };
  };
}

export function normalizeTikhubTiktok(item: TikhubTiktokItem): CandidateMention | null {
  const v = item.aweme_info;
  if (!v || v.is_ads) return null;
  const id = v.aweme_id && /^\d{5,25}$/.test(v.aweme_id) ? v.aweme_id : null;
  const publishedAt = fromEpoch(v.create_time);
  if (!id || !publishedAt) return null;
  const handle = v.author?.unique_id ?? null;
  const s = v.statistics ?? {};
  const likes = num(s.digg_count);
  const comments = num(s.comment_count);
  const shares = num(s.share_count);
  return {
    externalId: `video:${id}`,
    sourceUrl: handle ? `https://www.tiktok.com/@${handle}/video/${id}` : `https://www.tiktok.com/video/${id}`,
    authorExternalId: v.author?.uid ?? handle,
    authorDisplay: handle ? `@${handle}` : null,
    title: handle ? `@${handle} on TikTok` : null,
    content: excerpt(v.desc, 2000),
    publishedAt,
    engagement: engagementOf({ views: s.play_count, likes, comments, shares }),
    engagementScore: sum([likes, comments, shares]),
    matchText: v.desc ?? "",
    mentionType: "video",
    dataProvider: "tikhub",
  };
}

// ------------------------------------------------------------------ Instagram

export interface TikhubInstagramMedia {
  id?: string;
  code?: string;
  taken_at?: number;
  caption?: { text?: string } | null;
  user?: { username?: string; full_name?: string; id?: string; pk?: string } | null;
  like_count?: number;
  comment_count?: number;
  play_count?: number;
  ig_play_count?: number;
  reshare_count?: number;
  product_type?: string;
}

/** Every media object in a search response (the reels list is nested inside layout sections). */
export function instagramMediaIn(data: unknown): TikhubInstagramMedia[] {
  const out: TikhubInstagramMedia[] = [];
  const seen = new Set<string>();
  const walk = (o: unknown, depth: number) => {
    if (!o || typeof o !== "object" || depth > 12) return;
    if (Array.isArray(o)) {
      for (const v of o) walk(v, depth + 1);
      return;
    }
    const r = o as Record<string, unknown>;
    if (typeof r.taken_at === "number" && typeof r.code === "string") {
      const m = r as TikhubInstagramMedia;
      const key = String(m.id ?? m.code);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(m);
      }
      return;
    }
    for (const v of Object.values(r)) walk(v, depth + 1);
  };
  walk(data, 0);
  return out;
}

export function normalizeTikhubInstagram(m: TikhubInstagramMedia): CandidateMention | null {
  const mediaId = m.id ? String(m.id).split("_")[0] : null;
  const code = m.code && /^[A-Za-z0-9_-]{5,40}$/.test(m.code) ? m.code : null;
  const publishedAt = fromEpoch(m.taken_at);
  if (!(mediaId || code) || !publishedAt) return null;
  const handle = m.user?.username ?? null;
  const text = m.caption?.text ?? "";
  const likes = num(m.like_count);
  const comments = num(m.comment_count);
  const shares = num(m.reshare_count);
  const isReel = m.product_type === "clips" || m.product_type === undefined;
  return {
    externalId: `media:${mediaId ?? code}`,
    sourceUrl: code ? `https://www.instagram.com/${isReel ? "reel" : "p"}/${code}/` : "https://www.instagram.com/",
    authorExternalId: m.user?.id ?? m.user?.pk ?? handle,
    authorDisplay: handle ? `@${handle}` : null,
    title: handle ? `@${handle} on Instagram` : null,
    content: excerpt(text, 2200),
    publishedAt,
    engagement: engagementOf({ likes, comments, shares, views: m.ig_play_count ?? m.play_count }),
    engagementScore: sum([likes, comments, shares]),
    matchText: text,
    mentionType: "post",
    dataProvider: "tikhub",
  };
}

// ------------------------------------------------------------------ X (raw GraphQL, web_v2)

type Json = Record<string, unknown>;
const obj = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** A GraphQL tweet result → the flat shape of TikHub's first X search. */
function flatTweet(result: unknown): TikhubTweet | null {
  let r = obj(result);
  if (r?.__typename === "TweetWithVisibilityResults") r = obj(r.tweet);
  const legacy = obj(r?.legacy);
  if (!r || !legacy) return null;
  const user = obj(obj(obj(r.core)?.user_results)?.result);
  const handle = str(obj(user?.core)?.screen_name) ?? str(obj(user?.legacy)?.screen_name);
  const longText = str(obj(obj(obj(r.note_tweet)?.note_tweet_results)?.result)?.text);
  return {
    type: "tweet",
    tweet_id: str(r.rest_id) ?? str(legacy.id_str),
    screen_name: handle,
    created_at: str(legacy.created_at),
    text: longText ?? str(legacy.full_text),
    lang: str(legacy.lang),
    favorites: num(legacy.favorite_count),
    retweets: num(legacy.retweet_count),
    replies: num(legacy.reply_count),
    quotes: num(legacy.quote_count),
    bookmarks: num(legacy.bookmark_count),
    views: str(obj(r.views)?.count) ?? num(obj(r.views)?.count),
    conversation_id: str(legacy.conversation_id_str),
  };
}

/**
 * Tweets and the next-page cursor from a raw X SearchTimeline response (TikHub web_v2).
 * `null` when the response doesn't have the timeline at all (an unexpected shape).
 */
export function xGraphqlTimeline(data: unknown): { tweets: TikhubTweet[]; cursor: string | null } | null {
  const root = obj(data);
  const sbq = obj(root?.search_by_raw_query) ?? obj(obj(root?.data)?.search_by_raw_query);
  const instructions = obj(obj(sbq?.search_timeline)?.timeline)?.instructions;
  if (!Array.isArray(instructions)) return null;
  const tweets: TikhubTweet[] = [];
  let cursor: string | null = null;
  const take = (content: Json | null) => {
    if (!content) return;
    if (content.cursorType === "Bottom" && typeof content.value === "string") cursor = content.value;
    const item = obj(content.itemContent);
    if (item) {
      const t = flatTweet(obj(item.tweet_results)?.result);
      if (t) tweets.push(t);
    }
    for (const m of arr(content.items)) take(obj(obj(m)?.item));
  };
  for (const ins of instructions) {
    const i = obj(ins);
    for (const e of arr(i?.entries)) take(obj(obj(e)?.content));
    take(obj(obj(i?.entry)?.content));
  }
  return { tweets, cursor };
}
