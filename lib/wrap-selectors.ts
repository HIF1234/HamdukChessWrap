import type { ChessWrapData, TimeControlRatingStats } from "./types"

/** Rating stats for the player's main (most-played) time control. Never mixes time controls. */
export function mainRatingStats(data: ChessWrapData): TimeControlRatingStats | undefined {
  return data.ratingByTimeControl.find((r) => r.timeControl === data.mainTimeControl) ?? data.ratingByTimeControl[0]
}
