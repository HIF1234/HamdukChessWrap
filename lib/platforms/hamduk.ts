import type { ChessGame, EndMethod, GameResult, TimeControl } from "../types"
import { UNKNOWN_OPENING, openingFromEco } from "../openings"
import { type PlatformFetchResult, type ProgressFn, PlatformError, inSeason, plausibleDuration, sortAscending } from "./shared"

/**
 * Hamduk Chess wraps.
 *
 * Full wrap (plan §4.3): GET {play}/api/app/v1/wrap/{username}?year=&cursor= returns
 * every finished public game of the year with PGN, opening and rating change.
 * If it fails, or the player has no public human games this year, we fall back to the starter wrap.
 *
 * Starter wrap (plan §4.2): built from the public profile endpoint
 * GET https://play.chess.hamduk.com.ng/api/app/v1/profile/{username}
 * which returns lifetime totals plus the last 20 games (no PGN, no per-game rating).
 *
 * The endpoint has no CORS headers, so the browser calls our own server route
 * (app/api/hamduk/[username]), which proxies and caches it.
 */

export const HAMDUK_PLAY_BASE = "https://play.chess.hamduk.com.ng"
export const HAMDUK_USERNAME_RE = /^[a-z0-9_]{1,64}$/

export interface HamdukProfileGame {
  id: string
  color: "white" | "black"
  opponent: string | null
  opponentRating: number | null
  outcome: "win" | "loss" | "draw" | "ongoing"
  timeControl: string
  endReason: string | null
  ply: number | null
  createdAt: string
  endedAt: string | null
}

export interface HamdukProfileResponse {
  profile: {
    id: string
    username: string
    country: string | null
    rating: number
    games_played: number
    wins: number
    losses: number
    draws: number
    created_at: string
  } | null
  rank: number | null
  games: HamdukProfileGame[]
}

// src/lib/time-controls.ts on the play platform
const TIME_CONTROLS: Record<string, TimeControl> = {
  "1+0": "bullet",
  "2+1": "bullet",
  "3+0": "blitz",
  "3+2": "blitz",
  "5+0": "blitz",
  "10+0": "rapid",
  "15+10": "rapid",
  "30+0": "classical",
}

export function hamdukTimeControl(tc: string): TimeControl {
  if (TIME_CONTROLS[tc]) return TIME_CONTROLS[tc]
  const m = tc.match(/^(\d+)\+(\d+)$/)
  if (!m) return "classical"
  // Same estimate Lichess uses: base + 40 × increment
  const est = Number(m[1]) * 60 + 40 * Number(m[2])
  if (est < 180) return "bullet"
  if (est < 480) return "blitz"
  if (est < 1500) return "rapid"
  return "classical"
}

const DROPPED_END_REASONS = new Set(["abort", "first_move_timeout"])

const END_REASONS: Record<string, EndMethod> = {
  checkmate: "checkmate",
  resignation: "resignation",
  stalemate: "stalemate",
  agreement: "agreement",
  flag: "timeout",
  timeout: "timeout",
  abandoned: "abandoned",
  disconnect: "abandoned",
}

export function normalizeHamdukGame(raw: HamdukProfileGame, username: string): ChessGame | null {
  if (raw.outcome === "ongoing") return null
  if (raw.endReason && DROPPED_END_REASONS.has(raw.endReason)) return null

  const result: GameResult = raw.outcome
  const endMethod: EndMethod = (raw.endReason && END_REASONS[raw.endReason]) || "other"
  const opponent = raw.opponent || "Anonymous"
  const plies = typeof raw.ply === "number" ? raw.ply : undefined

  return {
    id: raw.id,
    date: new Date(raw.createdAt),
    white: raw.color === "white" ? username : opponent,
    black: raw.color === "black" ? username : opponent,
    result,
    timeControl: hamdukTimeControl(raw.timeControl),
    // The profile endpoint has no per-game rating for the player; 0 = unknown,
    // and rating stats skip it.
    whiteRating: raw.color === "white" ? 0 : raw.opponentRating ?? 0,
    blackRating: raw.color === "black" ? 0 : raw.opponentRating ?? 0,
    moves: "",
    opening: UNKNOWN_OPENING,
    termination: endMethod,
    endMethod,
    pgn: "",
    userColor: raw.color,
    userRating: 0,
    opponentRating: raw.opponentRating ?? 0,
    plies,
    moveCount: plies !== undefined ? Math.ceil(plies / 2) : undefined,
    durationSec: plausibleDuration(Date.parse(raw.createdAt), raw.endedAt ? Date.parse(raw.endedAt) : undefined),
    gameUrl: `${HAMDUK_PLAY_BASE}/play/${raw.id}`,
    variant: "standard",
  }
}

// ---------- full wrap (plan §4.3) ----------

export interface HamdukWrapPlayer {
  username: string
  ratingBefore: number | null
  ratingDelta: number | null
}

export interface HamdukWrapGame {
  id: string
  createdAt: string
  endedAt: string | null
  timeControl: string
  initialSec: number | null
  incrementSec: number | null
  variant: string
  rated: boolean
  correspondence: boolean
  result: "white" | "black" | "draw" | string | null
  endReason: string | null
  ply: number
  pgn: string
  eco: string | null
  opening: string | null
  white: HamdukWrapPlayer
  black: HamdukWrapPlayer
}

export interface HamdukWrapPage {
  version: number
  profile: Omit<NonNullable<HamdukProfileResponse["profile"]>, "id"> | null
  year: number
  rank?: number | null
  ratings?: { timeControl: string; variant: string; rating: number; gamesPlayed: number }[]
  games: HamdukWrapGame[]
  nextCursor: string | null
}

export function isHamdukWrapPage(body: unknown): body is HamdukWrapPage {
  const b = body as HamdukWrapPage | null
  return Boolean(b && typeof b === "object" && b.version === 1 && Array.isArray(b.games) && "profile" in b)
}

const DRAW_END_REASONS: Record<string, EndMethod> = {
  stalemate: "stalemate",
  agreement: "agreement",
  draw: "agreement",
  repetition: "repetition",
  threefold: "repetition",
  threefold_repetition: "repetition",
  insufficient: "insufficient",
  insufficient_material: "insufficient",
  fifty_move: "fifty-move",
  "fifty-move": "fifty-move",
  timeout_vs_insufficient: "timeout-vs-insufficient",
}

function clockTimeControl(raw: HamdukWrapGame): TimeControl {
  if (raw.correspondence) return "classical"
  if (typeof raw.initialSec === "number") return hamdukTimeControl(`${Math.round(raw.initialSec / 60)}+${raw.incrementSec ?? 0}`)
  return hamdukTimeControl(raw.timeControl)
}

export function normalizeHamdukWrapGame(raw: HamdukWrapGame, username: string): ChessGame | null {
  if (raw.endReason && DROPPED_END_REASONS.has(raw.endReason)) return null
  if (raw.result !== "white" && raw.result !== "black" && raw.result !== "draw") return null
  const me = username.toLowerCase()
  const userColor = raw.white.username.toLowerCase() === me ? "white" : raw.black.username.toLowerCase() === me ? "black" : null
  if (!userColor) return null

  const user = raw[userColor]
  const opponent = raw[userColor === "white" ? "black" : "white"]
  const result: GameResult = raw.result === "draw" ? "draw" : raw.result === userColor ? "win" : "loss"
  const endMethod: EndMethod =
    (raw.endReason && (result === "draw" ? DRAW_END_REASONS[raw.endReason] : END_REASONS[raw.endReason])) ||
    (raw.endReason && END_REASONS[raw.endReason]) ||
    "other"
  // Unrated games keep a rating on the record but don't move it: leave them off the rating line.
  const userRating = raw.rated ? user.ratingBefore ?? 0 : 0
  const name = (p: HamdukWrapPlayer) => (p.username && p.username !== "—" ? p.username : "Anonymous")
  const plies = raw.ply > 0 ? raw.ply : undefined

  return {
    id: raw.id,
    date: new Date(raw.createdAt),
    white: name(raw.white),
    black: name(raw.black),
    result,
    timeControl: clockTimeControl(raw),
    whiteRating: raw.white.ratingBefore ?? 0,
    blackRating: raw.black.ratingBefore ?? 0,
    moves: "",
    opening: raw.opening ?? openingFromEco(raw.eco ?? undefined) ?? UNKNOWN_OPENING,
    openingName: raw.opening ?? undefined,
    ecoCode: raw.eco ?? undefined,
    termination: endMethod,
    endMethod,
    pgn: raw.pgn ?? "",
    userColor,
    userRating,
    opponentRating: opponent.ratingBefore ?? 0,
    rated: raw.rated,
    plies,
    moveCount: plies !== undefined ? Math.ceil(plies / 2) : undefined,
    durationSec: raw.correspondence
      ? undefined
      : plausibleDuration(Date.parse(raw.createdAt), raw.endedAt ? Date.parse(raw.endedAt) : undefined),
    gameUrl: `${HAMDUK_PLAY_BASE}/play/${raw.id}`,
    variant: raw.variant || "standard",
    // Daily games have their own rating: keep them off the live rating lines.
    ratingPool: raw.correspondence ? "correspondence" : undefined,
    ratingAfter: userRating && typeof user.ratingDelta === "number" ? userRating + user.ratingDelta : undefined,
  }
}

export function normalizeHamdukFull(pages: HamdukWrapPage[], year: number): PlatformFetchResult | null {
  const first = pages[0]
  if (!first?.profile) return null
  const p = first.profile
  const games = pages
    .flatMap((page) => page.games)
    .map((g) => normalizeHamdukWrapGame(g, p.username))
    .filter((g): g is ChessGame => g !== null && inSeason(g.date, year))
  return {
    games: sortAscending(games),
    profile: { country: p.country ?? undefined, joined: new Date(p.created_at) },
    coverage: {
      source: "full-season",
      gamesInSample: games.length,
      seasonTotalGames: games.length,
      hasPgn: games.some((g) => g.pgn),
      hasRatingHistory: games.some((g) => g.ratingAfter),
    },
    hamduk: { rank: first.rank ?? null, profileUrl: `${HAMDUK_PLAY_BASE}/profile/${p.username}` },
  }
}

export interface HamdukStarter extends PlatformFetchResult {
  /** Lifetime totals from the profile. The platform launched in 2026, so these are season totals. */
  totals: { games: number; wins: number; losses: number; draws: number; rating: number }
}

export function normalizeHamdukProfile(body: HamdukProfileResponse, year: number): HamdukStarter | null {
  if (!body.profile) return null
  const p = body.profile
  const games = body.games
    .map((g) => normalizeHamdukGame(g, p.username))
    .filter((g): g is ChessGame => g !== null && inSeason(g.date, year))

  return {
    games: sortAscending(games),
    profile: {
      country: p.country ?? undefined,
      joined: new Date(p.created_at),
      extras: { allTimeGames: p.games_played > 0 ? p.games_played : undefined },
    },
    totals: { games: p.games_played, wins: p.wins, losses: p.losses, draws: p.draws, rating: p.rating },
    coverage: {
      source: "recent-sample",
      gamesInSample: games.length,
      seasonTotalGames: p.games_played,
      hasPgn: false,
      hasRatingHistory: false,
      note: `From your last ${games.length} games`,
    },
    hamduk: { rank: body.rank, profileUrl: `${HAMDUK_PLAY_BASE}/profile/${p.username}` },
  }
}

/** Usernames are stored lowercase on the play platform; the profile lookup is case-sensitive. */
export function normalizeHamdukUsername(input: string): string | null {
  const u = input.trim().replace(/^@/, "").toLowerCase()
  return HAMDUK_USERNAME_RE.test(u) ? u : null
}

/** At 500 games a page: up to 10,000 games, far more than anyone plays on Hamduk in a year. */
const MAX_FULL_PAGES = 20

class FullWrapUnavailable extends Error {}

async function fetchHamdukFull(
  user: string,
  year: number,
  onProgress: ProgressFn | undefined,
  fetchImpl: typeof fetch,
): Promise<PlatformFetchResult | null> {
  const pages: HamdukWrapPage[] = []
  let cursor: string | null = null
  for (let i = 0; i < MAX_FULL_PAGES; i++) {
    const qs = new URLSearchParams({ full: "1", year: String(year) })
    if (cursor) qs.set("cursor", cursor)
    let res: Response
    try {
      res = await fetchImpl(`/api/hamduk/${user}?${qs}`)
    } catch {
      throw new FullWrapUnavailable()
    }
    if (res.status === 404) throw new PlatformError("not-found", `No Hamduk Chess player called "${user}".`)
    if (res.status === 429 && i > 0) throw new PlatformError("rate-limited", "Hamduk Chess is busy right now.")
    if (!res.ok) throw new FullWrapUnavailable()
    const body: unknown = await res.json().catch(() => null)
    if (!isHamdukWrapPage(body)) throw new FullWrapUnavailable()
    pages.push(body)
    const sofar = pages.reduce((n, p) => n + p.games.length, 0)
    onProgress?.({ stage: "games", gamesSoFar: sofar })
    cursor = body.nextCursor
    if (!cursor) break
  }
  return normalizeHamdukFull(pages, year)
}

/** Browser side: full wrap when the platform serves it, otherwise the starter wrap. */
export async function fetchHamdukSeason(
  username: string,
  year: number,
  onProgress?: ProgressFn,
  fetchImpl: typeof fetch = fetch,
): Promise<PlatformFetchResult> {
  const user = normalizeHamdukUsername(username)
  if (!user) throw new PlatformError("not-found", `No Hamduk Chess player called "${username}".`)
  onProgress?.({ stage: "profile", gamesSoFar: 0 })
  try {
    const full = await fetchHamdukFull(user, year, onProgress, fetchImpl)
    // No public human games this year (e.g. only bot games): the starter wrap still has the totals.
    if (full && full.games.length > 0) return full
  } catch (error) {
    if (error instanceof PlatformError) throw error
    // FullWrapUnavailable: the endpoint isn't live or failed; use the profile instead.
  }
  return fetchHamdukStarter(user, year, onProgress, fetchImpl)
}

async function fetchHamdukStarter(
  user: string,
  year: number,
  onProgress: ProgressFn | undefined,
  fetchImpl: typeof fetch,
): Promise<HamdukStarter> {
  onProgress?.({ stage: "profile", gamesSoFar: 0 })
  let res: Response
  try {
    res = await fetchImpl(`/api/hamduk/${user}`)
  } catch {
    throw new PlatformError("unavailable", "Couldn't reach Hamduk Chess.")
  }
  if (res.status === 404) throw new PlatformError("not-found", `No Hamduk Chess player called "${user}".`)
  if (res.status === 429) throw new PlatformError("rate-limited", "Hamduk Chess is busy right now.")
  if (!res.ok) throw new PlatformError("unavailable", "Couldn't reach Hamduk Chess.")

  const body = (await res.json()) as HamdukProfileResponse
  const starter = normalizeHamdukProfile(body, year)
  if (!starter) throw new PlatformError("not-found", `No Hamduk Chess player called "${user}".`)
  if (starter.totals.games === 0 && starter.games.length === 0) {
    throw new PlatformError("no-games", `${user} hasn't finished a game on Hamduk Chess yet.`)
  }
  onProgress?.({ stage: "games", gamesSoFar: starter.games.length })
  return starter
}
