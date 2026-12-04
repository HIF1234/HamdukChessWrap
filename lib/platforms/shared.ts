import type { PassportExtras } from "../types"
export type { PassportExtras }
import type { ChessGame, DataCoverage, Platform, TimeControl } from "../types"

export type PlatformErrorCode = "not-found" | "no-games" | "rate-limited" | "unavailable"

/** Errors the UI can turn into a specific, friendly message. */
export class PlatformError extends Error {
  constructor(
    public code: PlatformErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "PlatformError"
  }
}

export interface FetchProgress {
  stage: "profile" | "games" | "analysing" | "building"
  /** e.g. "March" while walking Chess.com monthly archives */
  label?: string
  gamesSoFar: number
  /** Known total, e.g. while reading games in the "building" stage */
  total?: number
}

export type ProgressFn = (progress: FetchProgress) => void

export interface PlayerProfile {
  country?: string
  title?: string
  joined?: Date
  /** Extras for the chess passport card; every one is optional. */
  extras?: PassportExtras
}

export interface PlatformFetchResult {
  games: ChessGame[]
  profile: PlayerProfile
  coverage: DataCoverage
  hamduk?: { rank: number | null; profileUrl: string }
  /** Hamduk starter wraps: lifetime totals from the profile (the platform launched in 2026). */
  totals?: { games: number; wins: number; losses: number; draws: number; rating: number }
}

export function timeControlFromSpeed(speed: string): TimeControl {
  const tc = speed.toLowerCase()
  if (tc.includes("bullet")) return "bullet" // includes Lichess "ultraBullet"
  if (tc.includes("blitz")) return "blitz"
  if (tc.includes("rapid")) return "rapid"
  return "classical" // Lichess classical/correspondence, Chess.com daily
}

/** Never trust API order (Lichess defaults to newest first). */
export function sortAscending(games: ChessGame[]): ChessGame[] {
  return [...games].sort((a, b) => a.date.getTime() - b.date.getTime())
}

/** Durations longer than this are idle/abandoned tabs, not time at the board. */
const MAX_PLAUSIBLE_DURATION_SEC = 6 * 60 * 60

export function plausibleDuration(startMs: number | undefined, endMs: number | undefined): number | undefined {
  if (!startMs || !endMs || !Number.isFinite(startMs) || !Number.isFinite(endMs)) return undefined
  const sec = Math.round((endMs - startMs) / 1000)
  if (sec <= 0 || sec > MAX_PLAUSIBLE_DURATION_SEC) return undefined
  return sec
}

export function seasonBounds(year: number): { start: Date; end: Date } {
  // Player's local time, 1 Jan 00:00 to 31 Dec 23:59:59.999
  return { start: new Date(year, 0, 1), end: new Date(year + 1, 0, 1, 0, 0, 0, -1) }
}

export function inSeason(date: Date, year: number): boolean {
  const { start, end } = seasonBounds(year)
  return date >= start && date <= end
}

export function platformLabel(platform: Platform): string {
  if (platform === "chess.com") return "Chess.com"
  if (platform === "lichess") return "Lichess"
  return "Hamduk Chess"
}
