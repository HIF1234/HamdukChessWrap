import type { ChessGame, EndMethod, GameResult } from "../types"
import { UNKNOWN_OPENING, openingFromEco } from "../openings"
import {
  PlatformError,
  type PlatformFetchResult,
  type PlayerProfile,
  type ProgressFn,
  plausibleDuration,
  seasonBounds,
  sortAscending,
  timeControlFromSpeed,
} from "./shared"

export const LICHESS_MAX_GAMES = 2000

interface LichessPlayer {
  user?: { name: string; id: string }
  aiLevel?: number
  rating?: number
  ratingDiff?: number
  analysis?: { accuracy?: number }
}

export interface LichessGame {
  id: string
  rated?: boolean
  variant?: string
  speed: string
  perf?: string // rating pool: speed for standard games, variant name otherwise
  createdAt: number
  lastMoveAt?: number
  status: string
  players: { white: LichessPlayer; black: LichessPlayer }
  winner?: "white" | "black"
  opening?: { eco?: string; name?: string }
  pgn?: string
}

// Statuses that mean no game was really played.
const DROPPED_STATUSES = new Set(["aborted", "noStart", "created", "started"])

function endMethodFor(status: string, result: GameResult): EndMethod {
  switch (status) {
    case "mate":
      return "checkmate"
    case "resign":
      return "resignation"
    case "outoftime":
      return result === "draw" ? "timeout-vs-insufficient" : "timeout"
    case "timeout": // Lichess "timeout" = a player left the game
      return "abandoned"
    case "stalemate":
      return "stalemate"
    case "insufficientMaterialClaim":
      return "insufficient"
    case "draw": // agreement, or an automatic draw; the PGN pass refines this
      return "agreement"
    default: // cheat, variantEnd, unknownFinish
      return "other"
  }
}

function playerName(p: LichessPlayer): string {
  if (p.user?.name) return p.user.name
  if (p.aiLevel) return `Stockfish level ${p.aiLevel}`
  return "Anonymous"
}

export function normalizeLichessGame(raw: LichessGame, username: string): ChessGame | null {
  if (DROPPED_STATUSES.has(raw.status)) return null
  const me = username.toLowerCase()
  const userColor =
    raw.players.white.user?.id === me || raw.players.white.user?.name.toLowerCase() === me
      ? "white"
      : raw.players.black.user?.id === me || raw.players.black.user?.name.toLowerCase() === me
        ? "black"
        : null
  if (!userColor) return null

  const user = raw.players[userColor]
  const opponent = raw.players[userColor === "white" ? "black" : "white"]
  const result: GameResult = !raw.winner ? "draw" : raw.winner === userColor ? "win" : "loss"
  const endMethod = endMethodFor(raw.status, result)
  const isCorrespondence = raw.speed === "correspondence"
  const ecoCode = raw.opening?.eco
  const openingName = raw.opening?.name
  const userRating = user.rating ?? 0

  return {
    id: raw.id,
    date: new Date(raw.createdAt),
    white: playerName(raw.players.white),
    black: playerName(raw.players.black),
    result,
    timeControl: timeControlFromSpeed(raw.speed),
    whiteRating: raw.players.white.rating ?? 0,
    blackRating: raw.players.black.rating ?? 0,
    moves: "",
    opening: openingName ?? openingFromEco(ecoCode) ?? UNKNOWN_OPENING,
    openingName,
    termination: endMethod,
    endMethod,
    pgn: raw.pgn ?? "",
    userColor,
    userRating,
    opponentRating: opponent.rating ?? 0,
    ecoCode,
    rated: raw.rated === true,
    accuracy: user.analysis?.accuracy,
    durationSec: isCorrespondence ? undefined : plausibleDuration(raw.createdAt, raw.lastMoveAt),
    gameUrl: `https://lichess.org/${raw.id}`,
    variant: raw.variant ?? "standard",
    ratingPool: raw.perf ?? raw.speed,
    ratingAfter: userRating && typeof user.ratingDiff === "number" ? userRating + user.ratingDiff : undefined,
  }
}

/** Parse an NDJSON stream line by line so the UI can show progress on big exports. */
async function* ndjsonLines(res: Response): AsyncGenerator<string> {
  if (!res.body) {
    for (const line of (await res.text()).split("\n")) if (line.trim()) yield line
    return
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let newline: number
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      if (line) yield line
    }
  }
  if (buffer.trim()) yield buffer.trim()
}

export function parseLichessNdjson(text: string, username: string): ChessGame[] {
  const games: ChessGame[] = []
  for (const line of text.split("\n")) {
    if (!line.trim()) continue
    const game = normalizeLichessGame(JSON.parse(line), username)
    if (game) games.push(game)
  }
  return sortAscending(games)
}

export async function fetchLichessSeason(
  username: string,
  year: number,
  onProgress?: ProgressFn,
  fetchImpl: typeof fetch = fetch,
): Promise<PlatformFetchResult> {
  const user = encodeURIComponent(username.trim())
  onProgress?.({ stage: "profile", gamesSoFar: 0 })

  const profileRes = await fetchImpl(`https://lichess.org/api/user/${user}`)
  if (profileRes.status === 404) throw new PlatformError("not-found", "User not found on Lichess")
  if (profileRes.status === 429) throw new PlatformError("rate-limited", "Lichess is busy right now. Try again in a minute.")
  if (!profileRes.ok) throw new PlatformError("unavailable", "Couldn't reach Lichess")
  const p = await profileRes.json()
  if (p.disabled) throw new PlatformError("not-found", "User not found on Lichess")
  const profile: PlayerProfile = {
    country: p.profile?.flag || p.profile?.country || undefined,
    title: p.title || undefined,
    joined: p.createdAt ? new Date(p.createdAt) : undefined,
    extras: {
      membership: p.patron ? "Lichess Patron" : undefined,
      streamer: p.streamer ? true : undefined,
      allTimeGames: typeof p.count?.all === "number" && p.count.all > 0 ? p.count.all : undefined,
      hoursAllTime: typeof p.playTime?.total === "number" && p.playTime.total >= 3600 ? Math.round(p.playTime.total / 3600) : undefined,
      puzzleRating: typeof p.perfs?.puzzle?.rating === "number" && (p.perfs.puzzle.games ?? 0) > 0 ? p.perfs.puzzle.rating : undefined,
      puzzleRace: typeof p.perfs?.storm?.score === "number" && p.perfs.storm.score > 0 ? { name: "Puzzle Storm", score: p.perfs.storm.score } : undefined,
    },
  }

  const { start, end } = seasonBounds(year)
  const params = new URLSearchParams({
    since: String(start.getTime()),
    until: String(end.getTime()),
    max: String(LICHESS_MAX_GAMES),
    pgnInJson: "true",
    opening: "true",
    accuracy: "true",
    clocks: "false",
    evals: "false",
    // Deliberately newest-first (the API default): if the cap is hit we lose the
    // earliest games, not the latest ones that decide the current rating.
    // sortAscending() below puts them in date order.
  })
  const res = await fetchImpl(`https://lichess.org/api/games/user/${user}?${params}`, {
    headers: { Accept: "application/x-ndjson" },
  })
  if (res.status === 429) throw new PlatformError("rate-limited", "Lichess is busy right now. Try again in a minute.")
  if (!res.ok) throw new PlatformError("unavailable", "Failed to fetch games from Lichess")

  const games: ChessGame[] = []
  let received = 0
  for await (const line of ndjsonLines(res)) {
    received++
    try {
      const game = normalizeLichessGame(JSON.parse(line), username)
      if (game) games.push(game)
    } catch (error) {
      console.error("Failed to parse Lichess game:", error)
    }
    if (received % 25 === 0) onProgress?.({ stage: "games", gamesSoFar: received })
  }

  if (games.length === 0) throw new PlatformError("no-games", `No games found for this user in ${year}`)

  const capped = received >= LICHESS_MAX_GAMES
  return {
    games: sortAscending(games),
    profile,
    coverage: {
      source: "full-season",
      gamesInSample: games.length,
      seasonTotalGames: games.length,
      hasPgn: true,
      hasRatingHistory: true,
      capped,
      note: capped ? `Lichess wraps read up to ${LICHESS_MAX_GAMES.toLocaleString()} games, so your earliest games this year aren't included.` : undefined,
    },
  }
}
