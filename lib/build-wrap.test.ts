import { describe, expect, it } from "vitest"
import { Chess } from "chess.js"
import { buildWrapData, type BuildContext } from "./build-wrap"
import { fixture, fixtureJson, makeGame } from "./test-helpers"
import { normalizeChessComGame, type ChessComGame } from "./platforms/chesscom"
import { parseLichessNdjson } from "./platforms/lichess"
import { normalizeHamdukProfile } from "./platforms/hamduk"
import { sortAscending } from "./platforms/shared"
import { gambitKind, openingFromChessComUrl } from "./openings"
import type { ChessGame } from "./types"

const NOW = new Date("2026-12-02T12:00:00Z")
const coverage: BuildContext["coverage"] = {
  source: "full-season",
  gamesInSample: 0,
  seasonTotalGames: 0,
  hasPgn: true,
  hasRatingHistory: true,
}

const chessComGames = sortAscending(
  fixtureJson<{ games: ChessComGame[] }>("chesscom-2026-01.json")
    .games.map((g) => normalizeChessComGame(g, "hikaru"))
    .filter((g): g is ChessGame => g !== null),
)
const lichessGames = parseLichessNdjson(fixture("lichess-2026.ndjson"), "thibault")

const build = (games: ChessGame[], extra: Partial<BuildContext> = {}) =>
  buildWrapData(games, { username: "me", platform: "chess.com", year: 2026, coverage, now: NOW, ...extra })

describe("move counts", () => {
  it("equal chess.js ply counts for every game", () => {
    const data = build(chessComGames)
    let expectedPlies = 0
    let expectedUserMoves = 0
    for (const g of chessComGames) {
      const board = new Chess()
      board.loadPgn(g.pgn)
      const plies = board.history().length
      expectedPlies += plies
      expectedUserMoves += g.userColor === "white" ? Math.ceil(plies / 2) : Math.floor(plies / 2)
    }
    expect(data.totalPlies).toBe(expectedPlies)
    expect(data.activityStats.totalMovesPlayed).toBe(expectedUserMoves)
  })

  it("fastest win, longest and shortest game use real move numbers", () => {
    const data = build(chessComGames)
    const moves = chessComGames.map((g) => {
      const b = new Chess()
      b.loadPgn(g.pgn)
      return { g, moves: Math.ceil(b.history().length / 2) }
    })
    expect(data.player.longestGame?.moves).toBe(Math.max(...moves.map((m) => m.moves)))
    expect(data.player.shortestGame?.moves).toBe(Math.min(...moves.map((m) => m.moves)))
    const winMoves = moves.filter((m) => m.g.result === "win").map((m) => m.moves)
    expect(data.player.fastestWin?.moves).toBe(Math.min(...winMoves))
    expect(data.playstyle.averageGameLength).toBeGreaterThan(10)
    expect(data.playstyle.averageGameLength).toBeLessThan(120)
  })
})

describe("ordering", () => {
  it("uses the newest game for the current rating and keeps months in calendar order", () => {
    const games = [
      makeGame({ date: new Date("2026-03-01T10:00:00Z"), userRating: 1500, ratingAfter: 1508 }),
      makeGame({ date: new Date("2026-01-01T10:00:00Z"), userRating: 1400, ratingAfter: 1407 }),
      makeGame({ date: new Date("2026-02-01T10:00:00Z"), userRating: 1450, ratingAfter: 1458 }),
    ]
    const data = build(games) // deliberately unsorted input
    expect(data.player.currentRating).toBe(1508)
    expect(data.monthlyActivity.map((m) => m.month)).toEqual(["Jan", "Feb", "Mar"])
    expect(data.dateRange.start < data.dateRange.end).toBe(true)
  })
})

describe("ratings are per time control", () => {
  // Alternating bullet 1100 / blitz 1450: the old code saw +350 every switch.
  const games: ChessGame[] = []
  for (let i = 0; i < 10; i++) {
    const date = new Date(Date.UTC(2026, 0, 1 + i))
    games.push(makeGame({ date, timeControl: "bullet", userRating: 1100 + i }))
    games.push(makeGame({ date: new Date(date.getTime() + 3600_000), timeControl: "blitz", userRating: 1450 + 2 * i }))
  }
  games.push(makeGame({ date: new Date(Date.UTC(2026, 0, 20)), timeControl: "blitz", userRating: 1480 }))

  it("never diffs ratings across time controls", () => {
    const data = build(games)
    const blitz = data.ratingByTimeControl.find((r) => r.timeControl === "blitz")!
    const bullet = data.ratingByTimeControl.find((r) => r.timeControl === "bullet")!
    expect(blitz).toMatchObject({ start: 1450, end: 1480, peak: 1480, low: 1450, biggestGain: 1480 - 1468 })
    expect(bullet).toMatchObject({ start: 1100, end: 1109, biggestGain: 1 })
    expect(data.player.biggestRatingGain).toBeLessThan(350)
  })

  it("headline ratings come from the most-played time control", () => {
    const data = build(games)
    expect(data.mainTimeControl).toBe("blitz")
    expect(data.player.currentRating).toBe(1480)
    expect(data.player.bestRating).toBe(1480)
  })

  it("records the peak date", () => {
    const data = build(games)
    expect(data.ratingByTimeControl.find((r) => r.timeControl === "blitz")!.peakDate).toBe("2026-01-20")
  })
})

describe("links", () => {
  it("every highlight links to the game on its own platform", () => {
    for (const h of build(chessComGames).highlights) expect(h.game.gameUrl).toMatch(/^https:\/\/www\.chess\.com\/game\//)
    const li = build(lichessGames, { platform: "lichess", username: "thibault" })
    expect(li.highlights.length).toBeGreaterThan(0)
    for (const h of li.highlights) expect(h.game.gameUrl).toBe(`https://lichess.org/${h.game.id}`)
  })
})

describe("endings", () => {
  it("come from result codes and add up to the record", () => {
    const data = build(chessComGames)
    const sum = (o: Record<string, number | undefined>) => Object.values(o).reduce((a, b) => a! + (b ?? 0), 0)
    expect(sum(data.endings.wins)).toBe(data.player.wins)
    expect(sum(data.endings.losses)).toBe(data.player.losses)
    expect(sum(data.endings.draws)).toBe(data.player.draws)
    expect(data.endings.draws["timeout-vs-insufficient"]).toBe(1)
    expect(data.endings.draws.repetition).toBe(1)
  })

  it("Lichess 'draw' status is refined from the final position", () => {
    const repetitionPgn = `[Event "x"]\n\n1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 1/2-1/2`
    const data = build(
      [makeGame({ date: new Date("2026-05-01"), result: "draw", endMethod: "agreement", pgn: repetitionPgn })],
      { platform: "lichess" },
    )
    expect(data.endings.draws).toEqual({ repetition: 1 })
    expect(data.tacticalStats.threefoldDraws).toBe(1)
  })
})

describe("openings and gambits", () => {
  it("only counts real gambits", () => {
    expect(gambitKind("Italian Game: Two Knights Defense")).toBeNull()
    expect(gambitKind("Scotch Game")).toBeNull()
    expect(gambitKind("Petrov's Defense")).toBeNull()
    expect(gambitKind("Queen's Gambit Declined")).toBe("declined")
    expect(gambitKind("Queen's Gambit Accepted")).toBe("accepted")
    expect(gambitKind("Sicilian Defense: Morphy Gambit")).toBe("played")
  })

  it("turns Chess.com opening URLs into family: variation names", () => {
    expect(openingFromChessComUrl("https://www.chess.com/openings/Sicilian-Defense-Najdorf-Variation-6.Be3-e5")).toBe(
      "Sicilian Defense: Najdorf Variation",
    )
    expect(openingFromChessComUrl("https://www.chess.com/openings/Queens-Gambit-Declined-3.Nc3")).toBe(
      "Queen's Gambit Declined",
    )
  })

  it("groups openings by family, skips variants, and finds the real first moves of the top family", () => {
    const data = build(lichessGames, { platform: "lichess", username: "thibault" })
    expect(data.openingFamilies.every((f) => !f.name.includes(":"))).toBe(true)
    const totalOpeningGames = data.openingFamilies.reduce((s, f) => s + f.games, 0)
    const standardGames = lichessGames.filter((g) => g.variant === "standard").length
    expect(totalOpeningGames).toBeLessThanOrEqual(standardGames)
    expect(data.topOpeningLine).toMatch(/^1\. \S+/)
    expect(data.topOpenings.some((o) => o.name === "Unknown Opening")).toBe(false)
  })
})

describe("time at the board and coverage", () => {
  it("sums real durations only", () => {
    const data = build(chessComGames)
    const expected = chessComGames.reduce((s, g) => s + (g.durationSec ?? 0), 0)
    expect(data.timeOnBoard.totalSec).toBe(expected)
    expect(data.timeOnBoard.measuredGames).toBe(chessComGames.length)
  })

  it("Hamduk starter wraps take headline totals from the profile, not the 20-game sample", () => {
    const starter = normalizeHamdukProfile(fixtureJson("hamduk-profile.json"), 2026)!
    const data = build(starter.games, {
      platform: "hamduk",
      username: "hamduk_player_1",
      coverage: starter.coverage,
      totals: starter.totals,
      hamduk: starter.hamduk,
    })
    expect(data.player.totalGames).toBe(starter.totals.games)
    expect(data.player.wins).toBe(starter.totals.wins)
    expect(data.player.currentRating).toBe(starter.totals.rating)
    expect(data.coverage.source).toBe("recent-sample")
    expect(data.topOpenings).toEqual([]) // no PGN, so no openings rather than "Unknown Opening"
    expect(data.ratingByTimeControl).toEqual([]) // no per-game ratings
  })
})

describe("opponents", () => {
  it("never makes 'Anonymous' or the computer your rival", () => {
    const games = Array.from({ length: 6 }, (_, i) =>
      makeGame({ date: new Date(Date.UTC(2026, 1, i + 1)), black: "Anonymous", result: "loss" }),
    )
    games.push(makeGame({ date: new Date(Date.UTC(2026, 2, 1)), black: "tunde_k" }))
    const data = build(games)
    expect(data.rivalryStats.rival?.name).toBe("tunde_k")
    expect(data.rivalryStats.nemesis).toBeNull()
  })
})

describe("rating pools", () => {
  it("keeps ultraBullet, correspondence and variant ratings off the standard lines", () => {
    const d = (day: number) => new Date(Date.UTC(2026, 3, day))
    const games = [
      makeGame({ date: d(1), timeControl: "bullet", ratingPool: "ultraBullet", userRating: 1688 }),
      makeGame({ date: d(2), timeControl: "bullet", ratingPool: "bullet", userRating: 1800 }),
      makeGame({ date: d(3), timeControl: "bullet", ratingPool: "bullet", userRating: 1807 }),
      makeGame({ date: d(4), timeControl: "classical", ratingPool: "correspondence", userRating: 1960 }),
      makeGame({ date: d(5), timeControl: "classical", ratingPool: "classical", userRating: 1858 }),
      makeGame({ date: d(6), timeControl: "blitz", ratingPool: "threeCheck", variant: "threeCheck", userRating: 1728 }),
      makeGame({ date: d(7), timeControl: "classical", ratingPool: "chess960_daily", variant: "chess960", userRating: 1440 }),
    ]
    const data = build(games)
    const by = (tc: string) => data.ratingByTimeControl.find((r) => r.timeControl === tc)
    expect(by("bullet")).toMatchObject({ start: 1800, end: 1807, low: 1800 })
    expect(by("classical")).toMatchObject({ start: 1858, end: 1858, peak: 1858 })
    expect(by("blitz")).toBeUndefined()
    expect(data.player.totalGames).toBe(7) // still counted in totals
    expect(data.ratingProgression.every((p) => p.rating !== 1688 && p.rating !== 1960 && p.rating !== 1440)).toBe(true)
  })
})
