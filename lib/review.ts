import type { ChessWrapData, OpeningStats, TimeControl } from "./types"
import { isKnownOpening } from "./openings"
import { hamdukUrl } from "./hamduk"
import { personalityOf } from "./personality"

/**
 * Year in Review (plan §3.2): which chapters exist, what state they're in and
 * the derived numbers they show. Pure, so every empty and partial state is tested.
 * A chapter with no data stays in the index and says why in one line.
 */

export type ChapterId =
  | "overview"
  | "rating"
  | "activity"
  | "time-controls"
  | "openings"
  | "colours"
  | "opponents"
  | "game-quality"
  | "tactics"
  | "highlights"
  | "badges"
  | "coach"

export interface Chapter {
  id: ChapterId
  title: string
  status: "full" | "partial" | "empty"
  /** Why the chapter is empty or partial, in one line */
  note?: string
}

export type EngineState = "idle" | "running" | "done"

const TC_LABEL: Record<TimeControl, string> = { bullet: "Bullet", blitz: "Blitz", rapid: "Rapid", classical: "Classical" }

/** Chess.com has no live classical: its "classical" bucket is Daily (correspondence) chess. */
export function tcName(data: ChessWrapData, tc: TimeControl): string {
  return tc === "classical" && data.player.platform === "chess.com" && !data.isDemo ? "Daily" : TC_LABEL[tc]
}

const isHamduk = (d: ChessWrapData) => d.player.platform === "hamduk"
const HAMDUK_PGN_NOTE = "This is a Hamduk starter wrap. The full wrap needs public games against other players this year: play a few, then make your wrap again."

export function sampleNote(data: ChessWrapData): string | undefined {
  return data.coverage.source === "recent-sample" ? `From your last ${data.coverage.gamesInSample} games.` : undefined
}

export function reviewChapters(data: ChessWrapData, engine: EngineState = "done"): Chapter[] {
  const hasPgn = data.coverage.hasPgn
  const sample = sampleNote(data)
  const ratingTcs = data.ratingByTimeControl.filter((r) => r.games > 0 && r.start > 0)
  const knownOpenings = data.openingFamilies.filter((o) => isKnownOpening(o.name))
  const quality = data.playstyle
  const realGames = quality.realAccuracyGames ?? 0
  // gamesAnalyzed counts the platform's own accuracy games plus Stockfish's.
  const engineGames = Math.max(0, (quality.gamesAnalyzed ?? 0) - realGames)
  const opponentsKnown = Boolean(data.rivalryStats.rival || data.topOpponents?.length || data.rivalryStats.highestRatedOpponentFaced)

  const chapter = (id: ChapterId, title: string, status: Chapter["status"], note?: string): Chapter => ({ id, title, status, note })

  return [
    chapter("overview", "Overview", sample ? "partial" : "full", sample ? `Totals are for the whole year. Details are ${sample[0].toLowerCase()}${sample.slice(1)}` : undefined),

    ratingTcs.length
      ? chapter("rating", "Rating", "full")
      : chapter(
          "rating",
          "Rating",
          "empty",
          isHamduk(data)
            ? `The rating chart needs a rating for every game. ${HAMDUK_PGN_NOTE}`
            : "None of your games this year were rated.",
        ),

    chapter("activity", "Activity", sample ? "partial" : "full", sample),
    chapter("time-controls", "Time controls", sample ? "partial" : "full", sample),

    knownOpenings.length
      ? chapter("openings", "Openings", "full")
      : chapter(
          "openings",
          "Openings",
          "empty",
          !hasPgn
            ? `Openings need full game records. ${isHamduk(data) ? HAMDUK_PGN_NOTE : ""}`.trim()
            : "None of your games had an opening we could name.",
        ),

    chapter("colours", "White and Black", sample ? "partial" : "full", sample),

    opponentsKnown
      ? chapter("opponents", "Opponents", sample ? "partial" : "full", sample)
      : chapter("opponents", "Opponents", "empty", "No named opponents this year: every game was against Anonymous or the computer."),

    engineGames > 0 || realGames > 0
      ? chapter(
          "game-quality",
          "Game quality",
          "full",
          engine === "running" ? "Still checking more games with Stockfish…" : undefined,
        )
      : chapter(
          "game-quality",
          "Game quality",
          engine === "running" ? "partial" : "empty",
          engine === "running"
            ? "Analysing a sample of your games with Stockfish…"
            : data.isDemo
              ? "The sample wrap skips the engine check. Real wraps estimate accuracy from a sample of games."
              : !hasPgn
                ? `Game quality needs full game records. ${isHamduk(data) ? HAMDUK_PGN_NOTE : ""}`.trim()
                : "Stockfish didn't finish on this device, so there are no accuracy estimates this time.",
        ),

    hasPgn
      ? chapter("tactics", "Tactics and endings", "full")
      : chapter("tactics", "Tactics and endings", "partial", `Move-by-move tactics need full game records. ${isHamduk(data) ? HAMDUK_PGN_NOTE : ""}`.trim()),

    data.highlights.length
      ? chapter("highlights", "Highlights", "full")
      : chapter("highlights", "Highlights", "empty", "No standout games yet: win a few and they'll show up here."),

    data.achievements.length
      ? chapter("badges", "Badges", "full")
      : chapter("badges", "Badges", "empty", "No badges this year yet."),

    chapter("coach", "Coach's plan", "full"),
  ]
}

/** Best and worst openings with at least `min` games (plan: min 5). */
export function bestAndWorstOpenings(data: ChessWrapData, min = 5): { best: OpeningStats | null; worst: OpeningStats | null } {
  const eligible = data.openingFamilies.filter((o) => isKnownOpening(o.name) && o.games >= min)
  if (eligible.length < 2) return { best: eligible[0] ?? null, worst: null }
  const sorted = [...eligible].sort((a, b) => b.winRate - a.winRate || b.games - a.games)
  return { best: sorted[0], worst: sorted[sorted.length - 1] }
}

export interface PlanItem {
  title: string
  why: string
  action: string
  href: string
}

/**
 * The coach's plan, built from the player's own numbers. Each item links to
 * the matching Hamduk Chess trainer (plan §5.4).
 */
export function coachPlan(data: ChessWrapData): PlanItem[] {
  const items: PlanItem[] = []
  const link = (path: string, focus: string) => hamdukUrl(path, "coach_plan", { focus })
  const losses = Object.values(data.endings.losses).reduce((s, n) => s + (n ?? 0), 0)
  const timeLosses = data.endings.losses.timeout ?? 0
  const { worst } = bestAndWorstOpenings(data)
  const t = data.tacticalStats

  if (worst && worst.winRate < 45) {
    items.push({
      title: `Fix your ${worst.name}`,
      why: `You won ${Math.round(worst.winRate)}% of ${worst.games} games with it, your weakest opening.`,
      action: "Drill it in the openings trainer",
      href: link("/openings", "openings"),
    })
  }
  if (losses >= 5 && timeLosses / losses >= 0.25) {
    items.push({
      title: "Beat the clock",
      why: `${timeLosses} of your ${losses} losses came on time.`,
      action: "Play a few slower games against the bots",
      href: link("/play/bot", "clock"),
    })
  }
  if (t.missedMateInOneByUser > 0) {
    items.push({
      title: "Spot the finish",
      why: `You missed ${t.missedMateInOneByUser} mate${t.missedMateInOneByUser === 1 ? "" : "s"} in one${
        t.missedMateGamesChecked ? ` in your last ${t.missedMateGamesChecked} games` : ""
      }.`,
      action: "Solve today's mate puzzles",
      href: link("/puzzles", "tactics"),
    })
  }
  if (data.coverage.hasPgn && data.playstyle.averageGameLength > 0 && (t.uncastledGames ?? 0) / Math.max(1, data.player.totalGames) >= 0.3) {
    items.push({
      title: "Castle earlier",
      why: `You didn't castle in ${t.uncastledGames} games.`,
      action: "Review king safety lessons",
      href: link("/learn", "king_safety"),
    })
  }
  // Always end with endgames: the one skill every rating band can bank.
  items.push({
    title: "Convert more endgames",
    why:
      data.coverage.hasPgn && data.playstyle.averageGameLength >= 35
        ? `Your games run long (about ${data.playstyle.averageGameLength} moves): endgame technique decides them.`
        : "Winning positions still have to be won. A few endgame drills a week pay off fast.",
    action: "Open the endgame trainer",
    href: link("/endgame", "endgames"),
  })
  return items.slice(0, 4)
}

export function personaFor(data: ChessWrapData) {
  return personalityOf(data)
}

export function formatHours(totalSec: number): string {
  const h = totalSec / 3600
  if (h >= 10) return `${Math.round(h).toLocaleString("en-US")} h`
  if (h >= 1) return `${h.toFixed(1)} h`
  return `${Math.round(totalSec / 60)} min`
}

export function formatDate(value: Date | string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }): string {
  const d = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value)
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" })
}
