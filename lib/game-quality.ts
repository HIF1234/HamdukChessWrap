import type { ChessGame, PlaystyleAnalysis } from "./types"
import { isStandard } from "./pgn"

/**
 * Stockfish (WASM, in a Web Worker) over a bounded sample of games. Expensive,
 * so it runs on at most MAX_GAMES_TO_ANALYZE games, and the result says how
 * many it was based on so the UI can label it "estimated from N games".
 */
const MAX_GAMES_TO_ANALYZE = 12

export function pickAnalysisSample(games: ChessGame[]): ChessGame[] {
  const pool = games.filter((g) => isStandard(g) && g.pgn)
  const ids = new Set<string>()

  const bestWin = pool.filter((g) => g.result === "win").sort((a, b) => b.opponentRating - a.opponentRating)[0]
  if (bestWin) ids.add(bestWin.id)
  const worstLoss = pool.filter((g) => g.result === "loss").sort((a, b) => a.opponentRating - b.opponentRating)[0]
  if (worstLoss) ids.add(worstLoss.id)

  const slots = MAX_GAMES_TO_ANALYZE - ids.size
  if (slots > 0) {
    const step = Math.max(1, Math.floor(pool.length / slots))
    for (let i = 0; i < pool.length && ids.size < MAX_GAMES_TO_ANALYZE; i += step) ids.add(pool[i].id)
  }
  return pool.filter((g) => ids.has(g.id))
}

export type GameQualityPatch = Pick<
  PlaystyleAnalysis,
  | "averageAccuracy"
  | "averageACPL"
  | "totalBlunders"
  | "totalMistakes"
  | "totalInaccuracies"
  | "gamesAnalyzed"
  | "realAccuracyGames"
  | "realAccuracyAverage"
>

export async function estimateGameQuality(games: ChessGame[]): Promise<GameQualityPatch | null> {
  if (typeof window === "undefined") return null
  const { analyzeGameWithEngine } = await import("./engine-analysis")

  const real = games.filter((g) => typeof g.accuracy === "number")
  const realAccuracyAverage = real.length
    ? Math.round((real.reduce((s, g) => s + g.accuracy!, 0) / real.length) * 10) / 10
    : null

  // Spend the engine budget on games without the platform's own accuracy.
  const needEstimate = games.filter((g) => typeof g.accuracy !== "number")
  const sample = pickAnalysisSample(needEstimate.length > 0 ? needEstimate : games)

  let accuracySum = 0
  let acplSum = 0
  let blunders = 0
  let mistakes = 0
  let inaccuracies = 0
  let analyzed = 0
  for (const game of sample) {
    try {
      const r = await analyzeGameWithEngine(game.pgn, game.userColor)
      if (!r) continue
      accuracySum += r.accuracy
      acplSum += r.acpl
      blunders += r.blunders
      mistakes += r.mistakes
      inaccuracies += r.inaccuracies
      analyzed++
    } catch (error) {
      console.error("Engine analysis failed for game", game.id, error)
    }
  }

  if (analyzed === 0) {
    return {
      averageAccuracy: realAccuracyAverage ?? 0,
      averageACPL: 0,
      totalBlunders: 0,
      totalMistakes: 0,
      totalInaccuracies: 0,
      gamesAnalyzed: real.length,
      realAccuracyGames: real.length,
      realAccuracyAverage,
    }
  }

  const scale = games.length / analyzed
  const combinedAccuracy = (accuracySum + real.length * (realAccuracyAverage ?? 0)) / (analyzed + real.length)
  return {
    averageAccuracy: Math.round(combinedAccuracy * 10) / 10,
    averageACPL: Math.round((acplSum / analyzed) * 10) / 10,
    totalBlunders: Math.round((blunders / analyzed) * scale),
    totalMistakes: Math.round((mistakes / analyzed) * scale),
    totalInaccuracies: Math.round((inaccuracies / analyzed) * scale),
    gamesAnalyzed: analyzed + real.length,
    realAccuracyGames: real.length,
    realAccuracyAverage,
  }
}
