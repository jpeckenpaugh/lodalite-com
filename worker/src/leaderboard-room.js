// Lodalite.com ephemeral cross-player leaderboard Durable Object.
// A single instance (named "global") keeps bounded top-entry lists in memory.
// No D1/KV/storage persistence: entries reset if the Durable Object is evicted.

import { isValidGameId } from "./util.js";

export const LEADERBOARD_TIERS = Object.freeze(["easy", "medium", "pro", "ascend"]);
export const DEFAULT_LEADERBOARD_LIMIT = 20;
export const MAX_LEADERBOARD_LIMIT = 50;
export const MAX_LEADERBOARD_ENTRIES = 200;
export const MAX_LEADERBOARD_BUCKETS = 512;
export const MAX_LEADERBOARD_SCORE = 999999999;
export const MAX_LEADERBOARD_NAME_LENGTH = 16;

const TIER_SET = new Set(LEADERBOARD_TIERS);
const NAME_PATTERN = /^[A-Za-z0-9 ._-]+$/;

export function isLeaderboardTier(value) {
  return typeof value === "string" && TIER_SET.has(value);
}

export function isLeaderboardTierCycleValid(tier, cycle) {
  switch (tier) {
    case "easy":
      return cycle === 1;
    case "medium":
      return cycle === 2;
    case "pro":
      return cycle === 3;
    case "ascend":
      return cycle >= 4;
    default:
      return false;
  }
}

// Validates and normalizes a submission. Returns { entry } (without `at`) or
// { error } with a short client-safe message.
export function validateLeaderboardEntry(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "invalid request body" };
  }

  if (typeof input.name !== "string") return { error: "invalid name" };
  const trimmedName = input.name.trim();
  if (
    trimmedName.length < 1 ||
    trimmedName.length > MAX_LEADERBOARD_NAME_LENGTH ||
    !NAME_PATTERN.test(trimmedName)
  ) {
    return { error: "invalid name" };
  }
  const name = trimmedName.toUpperCase();

  if (!isValidGameId(input.gameId)) return { error: "invalid game id" };

  if (!isLeaderboardTier(input.tier)) return { error: "invalid tier" };

  const cycle = input.cycle;
  if (!Number.isInteger(cycle) || cycle < 1 || cycle > 99) {
    return { error: "invalid cycle" };
  }
  if (!isLeaderboardTierCycleValid(input.tier, cycle)) {
    return { error: "tier/cycle mismatch" };
  }

  const score = input.score;
  if (
    typeof score !== "number" ||
    !Number.isInteger(score) ||
    score < 0 ||
    score > MAX_LEADERBOARD_SCORE
  ) {
    return { error: "invalid score" };
  }

  let time = null;
  if (input.time !== undefined && input.time !== null) {
    if (typeof input.time !== "number" || !Number.isFinite(input.time) || input.time < 0) {
      return { error: "invalid time" };
    }
    time = input.time;
  }

  return { entry: { name, gameId: input.gameId, tier: input.tier, cycle, score, time } };
}

// Rank order: score descending, then numeric time ascending (timed entries
// before untimed), then submission time (at) ascending.
export function compareLeaderboardEntries(a, b) {
  if (a.score !== b.score) return b.score - a.score;

  const aTimed = typeof a.time === "number" && Number.isFinite(a.time);
  const bTimed = typeof b.time === "number" && Number.isFinite(b.time);
  if (aTimed && bTimed && a.time !== b.time) return a.time - b.time;
  if (aTimed !== bTimed) return aTimed ? -1 : 1;

  return a.at - b.at;
}

function bucketKey(gameId, tier) {
  return `${gameId}|${tier}`;
}

// Insert into an already-sorted capped array. Entries that fall outside the
// top `cap` are dropped, keeping memory bounded.
function insertCapped(sortedEntries, entry, cap) {
  let lo = 0;
  let hi = sortedEntries.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (compareLeaderboardEntries(sortedEntries[mid], entry) <= 0) lo = mid + 1;
    else hi = mid;
  }
  if (lo >= cap) return false;
  sortedEntries.splice(lo, 0, entry);
  if (sortedEntries.length > cap) sortedEntries.length = cap;
  return true;
}

function jsonResponse(data, status = 200, extraHeaders = undefined) {
  const headers = new Headers(extraHeaders);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers });
}

export class LeaderboardRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.globalEntries = [];
    this.buckets = new Map();
  }

  async fetch(request) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/list") return this.handleList(request, url);
      if (url.pathname === "/submit") return await this.handleSubmit(request);
      return jsonResponse({ error: "not found" }, 404);
    } catch {
      return jsonResponse({ error: "internal error" }, 500);
    }
  }

  handleList(request, url) {
    if (request.method !== "GET") {
      return jsonResponse({ error: "method not allowed" }, 405, { Allow: "GET" });
    }

    const game = url.searchParams.get("game") || null;
    const tier = url.searchParams.get("tier") || null;
    let limit = DEFAULT_LEADERBOARD_LIMIT;
    const rawLimit = url.searchParams.get("limit");
    if (rawLimit !== null) {
      const parsed = Number(rawLimit);
      if (Number.isSafeInteger(parsed) && parsed >= 1) {
        limit = Math.min(parsed, MAX_LEADERBOARD_LIMIT);
      }
    }

    let entries;
    if (game && tier) {
      entries = (this.buckets.get(bucketKey(game, tier)) || []).slice(0, limit);
    } else if (game || tier) {
      const matching = [];
      for (const bucket of this.buckets.values()) {
        for (const entry of bucket) {
          if (game && entry.gameId !== game) continue;
          if (tier && entry.tier !== tier) continue;
          matching.push(entry);
        }
      }
      matching.sort(compareLeaderboardEntries);
      entries = matching.slice(0, limit);
    } else {
      entries = this.globalEntries.slice(0, limit);
    }

    return jsonResponse({ entries });
  }

  async handleSubmit(request) {
    if (request.method !== "POST") {
      return jsonResponse({ error: "method not allowed" }, 405, { Allow: "POST" });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: "invalid JSON body" }, 400);
    }
    const { entry: validated, error } = validateLeaderboardEntry(body);
    if (error) return jsonResponse({ error }, 400);

    const entry = {
      name: validated.name,
      gameId: validated.gameId,
      tier: validated.tier,
      cycle: validated.cycle,
      score: validated.score,
      time: validated.time,
      at: Date.now(),
    };

    insertCapped(this.globalEntries, entry, MAX_LEADERBOARD_ENTRIES);

    const key = bucketKey(entry.gameId, entry.tier);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      if (this.buckets.size >= MAX_LEADERBOARD_BUCKETS) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== undefined) this.buckets.delete(oldestKey);
      }
      bucket = [];
      this.buckets.set(key, bucket);
    }
    insertCapped(bucket, entry, MAX_LEADERBOARD_ENTRIES);

    return jsonResponse({
      entry,
      entries: this.globalEntries.slice(0, DEFAULT_LEADERBOARD_LIMIT),
    });
  }
}
