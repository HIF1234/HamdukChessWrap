import type { ChessGame, EndMethod, GameResult } from "../types"
import { UNKNOWN_OPENING, openingFromChessComUrl, openingFromEco } from "../openings"
import {
  PlatformError,
  type PlatformFetchResult,
  type PlayerProfile,
  type ProgressFn,
  inSeason,
  seasonBounds,
  plausibleDuration,
  sortAscending,
  timeControlFromSpeed,
  type PassportExtras,
} from "./shared"

const API = "https://api.chess.com/pub/player"

// https://www.chess.com/news/view/published-data-api#game-results
const DRAW_CODES: Record<string, EndMethod> = {
  agreed: "agreement",
  repetition: "repetition",
  stalemate: "stalemate",
  insufficient: "insufficient",
  "50move": "fifty-move",
  timevsinsufficient: "timeout-vs-insufficient",
}

const LOSS_CODES: Record<string, EndMethod> = {
  checkmated: "checkmate",
  resigned: "resignation",
  timeout: "timeout",
  abandoned: "abandoned",
  // "lose", "kingofthehill", "threecheck", "bughousepartnerlose" → other
}

interface ChessComSide {
  username: string
  rating: number
  result: string
}

export interface ChessComGame {
  url: string
  uuid?: string
  pgn?: string
  end_time: number
  rated?: boolean
  time_class: string
  rules?: string // "chess" | "chess960" | "crazyhouse" | ...
  accuracies?: { white: number; black: number }
  white: ChessComSide
  black: ChessComSide
}

function pgnHeader(pgn: string | undefined, name: string): string | undefined {
  if (!pgn) return undefined
  return pgn.match(new RegExp(`\\[${name} "([^"]*)"\\]`))?.[1]
}

function startTimeMs(pgn: string | undefined): number | undefined {
  const date = pgnHeader(pgn, "UTCDate")
  const time = pgnHeader(pgn, "UTCTime")
  if (!date || !time) return undefined
  const ms = Date.parse(`${date.replace(/\./g, "-")}T${time}Z`)
  return Number.isNaN(ms) ? undefined : ms
}

export function normalizeChessComGame(raw: ChessComGame, username: string): ChessGame | null {
  const me = username.toLowerCase()
  const userColor = raw.white.username.toLowerCase() === me ? "white" : raw.black.username.toLowerCase() === me ? "black" : null
  if (!userColor) return null

  const user = raw[userColor]
  const opponent = raw[userColor === "white" ? "black" : "white"]

  let result: GameResult
  let endMethod: EndMethod
  if (user.result === "win") {
    result = "win"
    endMethod = LOSS_CODES[opponent.result] ?? "other"
  } else if (DRAW_CODES[user.result]) {
    result = "draw"
    endMethod = DRAW_CODES[user.result]
  } else {
    result = "loss"
    endMethod = LOSS_CODES[user.result] ?? "other"
  }

  const endMs = raw.end_time * 1000
  const startMs = startTimeMs(raw.pgn)
  const isDaily = raw.time_class === "daily"
  const ecoCode = pgnHeader(raw.pgn, "ECO")
  const openingName = openingFromChessComUrl(pgnHeader(raw.pgn, "ECOUrl"))
  const opening = openingName ?? openingFromEco(ecoCode) ?? UNKNOWN_OPENING
  const variant = !raw.rules || raw.rules === "chess" ? "standard" : raw.rules

  return {
    id: raw.uuid ?? raw.url,
    date: new Date(startMs && !isDaily ? startMs : endMs),
    white: raw.white.username,
    black: raw.black.username,
    result,
    timeControl: timeControlFromSpeed(raw.time_class),
    whiteRating: raw.white.rating,
    blackRating: raw.black.rating,
    moves: "",
    opening,
    openingName,
    termination: endMethod,
    endMethod,
    pgn: raw.pgn ?? "",
    userColor,
    userRating: user.rating,
    opponentRating: opponent.rating,
    ecoCode,
    rated: raw.rated !== false,
    // Chess.com's own Game Review accuracy: real, not estimated.
    accuracy: raw.accuracies ? raw.accuracies[userColor] : undefined,
    durationSec: isDaily ? undefined : plausibleDuration(startMs, endMs),
    gameUrl: raw.url,
    variant,
    ratingPool: `${raw.rules ?? "chess"}_${raw.time_class}`,
  }
}

async function getJson(url: string, fetchImpl: typeof fetch): Promise<{ status: number; body: any }> {
  // Chess.com answers parallel bursts with 429; we fetch serially and back off on 429.
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetchImpl(url)
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)))
      continue
    }
    return { status: res.status, body: res.ok ? await res.json() : null }
  }
  throw new PlatformError("rate-limited", "Chess.com is busy right now. Try again in a minute.")
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

/**
 * Monthly archives that can hold games from the season. Archives are by UTC month and the season
 * is in local time: east of UTC (offset < 0, e.g. Lagos) the first hours of 1 January sit in the
 * previous December's archive; west of it the last hours of 31 December sit in next January's.
 */
export function seasonArchives(archives: string[], year: number, tzOffsetMinutes: number): string[] {
  return archives.filter(
    (u) =>
      u.includes(`/games/${year}/`) ||
      (tzOffsetMinutes > 0 && u.endsWith(`/games/${year + 1}/01`)) ||
      (tzOffsetMinutes < 0 && u.endsWith(`/games/${year - 1}/12`)),
  )
}

const STAT_LABELS: Record<string, string> = { chess_bullet: "Bullet", chess_blitz: "Blitz", chess_rapid: "Rapid", chess_daily: "Daily" }
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : undefined)

/** Profile extras plus the stats page (all-time record, best ratings, puzzles). Never fails the wrap. */
async function chessComExtras(p: any, user: string, fetchImpl: typeof fetch): Promise<PassportExtras> {
  const extras: PassportExtras = {
    avatar: typeof p.avatar === "string" && p.avatar.startsWith("https://") ? p.avatar : undefined,
    membership: p.status === "premium" ? "Premium member" : undefined,
    league: typeof p.league === "string" && p.league.length < 30 ? p.league : undefined,
    followers: num(p.followers),
    streamer: p.is_streamer === true || undefined,
  }
  try {
    const s = (await getJson(`${API}/${user}/stats`, fetchImpl)).body
    if (s && typeof s === "object") {
      let games = 0
      let best: PassportExtras["bestEver"]
      for (const [key, label] of Object.entries(STAT_LABELS)) {
        const r = s[key]?.record
        if (r) games += (num(r.win) ?? 0) + (num(r.loss) ?? 0) + (num(r.draw) ?? 0)
        const b = num(s[key]?.best?.rating)
        if (b && (!best || b > best.rating)) best = { rating: b, label }
      }
      extras.allTimeGames = games || undefined
      extras.bestEver = best
      extras.puzzleRating = num(s.tactics?.highest?.rating)
      const rush = num(s.puzzle_rush?.best?.score)
      extras.puzzleRace = rush ? { name: "Puzzle Rush", score: rush } : undefined
    }
  } catch {
    // the stats page is a nice-to-have
  }
  return extras
}

export async function fetchChessComSeason(
  username: string,
  year: number,
  onProgress?: ProgressFn,
  fetchImpl: typeof fetch = fetch,
): Promise<PlatformFetchResult> {
  const user = encodeURIComponent(username.trim().toLowerCase())
  onProgress?.({ stage: "profile", gamesSoFar: 0 })

  // One profile request serves as both the existence check and the profile data.
  const profileRes = await getJson(`${API}/${user}`, fetchImpl)
  if (profileRes.status === 404 || profileRes.status === 410) {
    throw new PlatformError("not-found", `User not found on Chess.com`)
  }
  if (!profileRes.body) throw new PlatformError("unavailable", "Couldn't reach Chess.com")
  const p = profileRes.body
  const profile: PlayerProfile = {
    country: typeof p.country === "string" ? p.country.split("/").pop()?.toUpperCase() : undefined,
    title: p.title || undefined,
    joined: p.joined ? new Date(p.joined * 1000) : undefined,
    extras: await chessComExtras(p, user, fetchImpl),
  }

  const archivesRes = await getJson(`${API}/${user}/games/archives`, fetchImpl)
  const archives: string[] = archivesRes.body?.archives ?? []
  // Include January of the next year: a game started late on 31 Dec can end on 1 Jan.
  const wanted = seasonArchives(archives, year, seasonBounds(year).start.getTimezoneOffset())

  const games: ChessGame[] = []
  for (const url of wanted) {
    const month = Number(url.slice(-2))
    onProgress?.({ stage: "games", label: MONTHS[month - 1], gamesSoFar: games.length })
    const res = await getJson(url, fetchImpl)
    for (const raw of (res.body?.games ?? []) as ChessComGame[]) {
      const game = normalizeChessComGame(raw, username)
      if (game && inSeason(game.date, year)) games.push(game)
    }
  }

  if (games.length === 0) throw new PlatformError("no-games", `No games found for this user in ${year}`)

  return {
    games: sortAscending(games),
    profile,
    coverage: {
      source: "full-season",
      gamesInSample: games.length,
      seasonTotalGames: games.length,
      hasPgn: true,
      hasRatingHistory: true,
    },
  }
}
