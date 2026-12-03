import type { ChessGame, ChessWrapData, WrapConfig } from "./types"
import { WRAP_YEAR } from "./constants"
import { buildWrapData, type BuildContext } from "./build-wrap"
import { estimateGameQuality } from "./game-quality"
import { fetchChessComSeason } from "./platforms/chesscom"
import { fetchLichessSeason } from "./platforms/lichess"
import { fetchHamdukSeason, normalizeHamdukUsername } from "./platforms/hamduk"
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
    case "hamduk":
      return fetchHamdukSeason(config.username, year, onProgress)
    default:
      throw new PlatformError("unavailable", "Unknown platform.")
  }
}

export async function generateChessWrap(
  config: WrapConfig,
  onProgress?: ProgressFn,
): Promise<{ data: ChessWrapData; games: ChessGame[] }> {
  const year = config.year ?? WRAP_YEAR
  const fetched = await fetchSeason(config, onProgress)

  const total = fetched.games.length
  onProgress?.({ stage: "building", gamesSoFar: 0, total })
  // Hamduk usernames are stored lowercase: show the account's real name, not what was typed.
  const username = (config.platform === "hamduk" && normalizeHamdukUsername(config.username)) || config.username
  const ctx: BuildContext = {
    username,
    platform: config.platform,
    year,
    narrationMode: config.narrationMode ?? "coach",
    profile: fetched.profile,
    coverage: fetched.coverage,
    hamduk: fetched.hamduk,
    totals: fetched.totals,
  }
  const data = await buildOffMainThread(fetched.games, ctx, (done) =>
    onProgress?.({ stage: "building", gamesSoFar: done, total }),
  )
  return { data, games: fetched.games }
}

/** buildWrapData in a Web Worker when available; same function on the main thread otherwise. */
export function buildOffMainThread(
  games: ChessGame[],
  ctx: BuildContext,
  onProgress?: (done: number, total: number) => void,
): Promise<ChessWrapData> {
  if (typeof window === "undefined" || typeof Worker === "undefined") {
    return Promise.resolve(buildWrapData(games, ctx, onProgress))
  }
  return new Promise((resolve, reject) => {
    let worker: Worker
    try {
      worker = new Worker(new URL("./wrap-worker.ts", import.meta.url), { type: "module" })
    } catch {
      resolve(buildWrapData(games, ctx, onProgress))
      return
    }
    worker.onmessage = (event) => {
      const msg = event.data
      if (msg.type === "progress") onProgress?.(msg.done, msg.total)
      else if (msg.type === "done") {
        worker.terminate()
        resolve(msg.data)
      } else if (msg.type === "error") {
        worker.terminate()
        reject(new Error(msg.message))
      }
    }
    worker.onerror = () => {
      // Worker failed to load (old browser, CSP): fall back to the main thread.
      worker.terminate()
      try {
        resolve(buildWrapData(games, ctx, onProgress))
      } catch (error) {
        reject(error)
      }
    }
    worker.postMessage({ games, ctx })
  })
}

/** Stockfish sample over the season; returns a new wrap with game-quality numbers patched in. */
export async function withEngineAnalysis(data: ChessWrapData, games: ChessGame[]): Promise<ChessWrapData> {
  const patch = await estimateGameQuality(games)
  if (!patch) return data
  return { ...data, playstyle: { ...data.playstyle, ...patch } }
}
