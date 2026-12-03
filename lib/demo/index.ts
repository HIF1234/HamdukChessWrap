import type { ChessWrapData } from "../types"
import { reviveWrap } from "../wrap-store"

/** The sample wrap, loaded on demand so it never weighs down the landing page. */
export async function loadDemoWrap(): Promise<ChessWrapData> {
  const json = (await import("./demo-wrap.json")).default
  return reviveWrap(json)
}
