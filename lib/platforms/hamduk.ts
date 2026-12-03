import type { ChessGame, EndMethod, GameResult, TimeControl } from "../types"
import { UNKNOWN_OPENING } from "../openings"
import { type PlatformFetchResult, type ProgressFn, PlatformError, inSeason, plausibleDuration, sortAscending } from "./shared"

/**
 * Hamduk Chess "starter wrap" (plan §4.2): built from the public profile endpoint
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
    profile: { country: p.country ?? undefined, joined: new Date(p.created_at) },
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

/** Browser side: our route → normalised starter wrap. */
export async function fetchHamdukSeason(
  username: string,
  year: number,
  onProgress?: ProgressFn,
  fetchImpl: typeof fetch = fetch,
): Promise<HamdukStarter> {
  const user = normalizeHamdukUsername(username)
  if (!user) throw new PlatformError("not-found", `No Hamduk Chess player called "${username}".`)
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
