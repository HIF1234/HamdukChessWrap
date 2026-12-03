/// <reference lib="webworker" />
import { buildWrapData, type BuildContext } from "./build-wrap"
import type { ChessGame } from "./types"

// Runs the chess.js pass and aggregation off the main thread so the loading
// screen keeps animating on budget phones.
self.onmessage = (event: MessageEvent<{ games: ChessGame[]; ctx: BuildContext }>) => {
  const { games, ctx } = event.data
  try {
    const data = buildWrapData(games, ctx, (done, total) => self.postMessage({ type: "progress", done, total }))
    self.postMessage({ type: "done", data })
  } catch (error) {
    self.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) })
  }
}
