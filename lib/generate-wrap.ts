import type { ChessGame, ChessWrapData, WrapConfig } from "./types"
import { WRAP_YEAR } from "./constants"
import { buildWrapData } from "./build-wrap"
import { estimateGameQuality } from "./game-quality"
import { fetchChessComSeason } from "./platforms/chesscom"
import { fetchLichessSeason } from "./platforms/lichess"
import { PlatformError, type PlatformFetchResult, type ProgressFn } from "./platforms/shared"

export { PlatformError } from "./platforms/shared"

/**
 * Orchestration only: fetch → normalise/sort (in the platform modules) →
 * pure aggregation → engine sample. All maths lives in build-wrap.ts.
 *
 * Games are fetched from the browser on purpose: it spreads Chess.com and
 * Lichess rate limits across each player's own IP.
 */
export async function fetchSeason(config: WrapConfig, onProgress?: ProgressFn): Promise<PlatformFetchResult> {
  const year = config.year ?? WRAP_YEAR
  switch (config.platform) {
    case "chess.com":
      return fetchChessComSeason(config.username, year, onProgress)
    case "lichess":
      return fetchLichessSeason(config.username, year, onProgress)
    default:
      // Hamduk Chess goes through a server route (no CORS on its API). Phase 4.
      throw new PlatformError("unavailable", "Hamduk Chess wraps are coming soon.")
  }
}

export async function generateChessWrap(
  config: WrapConfig,
  onProgress?: ProgressFn,
): Promise<{ data: ChessWrapData; games: ChessGame[] }> {
  const year = config.year ?? WRAP_YEAR
  const fetched = await fetchSeason(config, onProgress)

  onProgress?.({ stage: "building", gamesSoFar: fetched.games.length })
  const data = buildWrapData(fetched.games, {
    username: config.username,
    platform: config.platform,
    year,
    narrationMode: config.narrationMode ?? "coach",
    profile: fetched.profile,
    coverage: fetched.coverage,
    hamduk: fetched.hamduk,
  })
  return { data, games: fetched.games }
}

/** Stockfish sample over the season; returns a new wrap with game-quality numbers patched in. */
export async function withEngineAnalysis(data: ChessWrapData, games: ChessGame[]): Promise<ChessWrapData> {
  const patch = await estimateGameQuality(games)
  if (!patch) return data
  return { ...data, playstyle: { ...data.playstyle, ...patch } }
}
