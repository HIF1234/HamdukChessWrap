import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import path from "node:path"
import { renderToString } from "react-dom/server"
import { buildWrapData, type BuildContext } from "./build-wrap"
import { bestAndWorstOpenings, coachPlan, reviewChapters, type ChapterId } from "./review"
import { fixture, fixtureJson, makeGame } from "./test-helpers"
import { normalizeChessComGame, type ChessComGame } from "./platforms/chesscom"
import { parseLichessNdjson } from "./platforms/lichess"
import { normalizeHamdukFull, normalizeHamdukProfile } from "./platforms/hamduk"
import { sortAscending } from "./platforms/shared"
import { reviveWrap } from "./wrap-store"
import type { ChessGame, ChessWrapData } from "./types"
import { YearReview } from "@/components/review/year-review"
import { CHAPTER_BODY } from "@/components/review/chapters"

const coverage: BuildContext["coverage"] = { source: "full-season", gamesInSample: 0, seasonTotalGames: 0, hasPgn: true, hasRatingHistory: true }
const build = (games: ChessGame[], extra: Partial<BuildContext> = {}) =>
  buildWrapData(games, { username: "me", platform: "chess.com", year: 2026, coverage, now: new Date("2026-12-02T12:00:00Z"), ...extra })

const chessCom = build(
  sortAscending(fixtureJson<{ games: ChessComGame[] }>("chesscom-2026-01.json").games.map((g) => normalizeChessComGame(g, "hikaru")).filter((g): g is ChessGame => g !== null)),
  { username: "hikaru" },
)
const lichess = build(parseLichessNdjson(fixture("lichess-2026.ndjson"), "thibault"), { username: "thibault", platform: "lichess" })
const starter = normalizeHamdukProfile(fixtureJson("hamduk-profile.json"), 2026)!
const hamduk = build(starter.games, { platform: "hamduk", username: "hamduk_player_1", coverage: starter.coverage, totals: starter.totals, hamduk: starter.hamduk })
const fullHamdukFetch = normalizeHamdukFull([fixtureJson("hamduk-wrap-2026-p1.json"), fixtureJson("hamduk-wrap-2026-p2.json")], 2026)!
const hamdukFull = build(fullHamdukFetch.games, { platform: "hamduk", username: "hamduk_player_1", coverage: fullHamdukFetch.coverage, hamduk: fullHamdukFetch.hamduk })
const demo = reviveWrap(JSON.parse(readFileSync(path.join(__dirname, "demo", "demo-wrap.json"), "utf8")))

const DATASETS: [string, ChessWrapData][] = [
  ["Chess.com", chessCom],
  ["Lichess", lichess],
  ["Hamduk starter", hamduk],
  ["Hamduk full", hamdukFull],
  ["demo", demo],
]
const BAD = /NaN|undefined|Infinity|Unknown Opening|\[object Object\]/
const ALL: ChapterId[] = ["overview", "rating", "activity", "time-controls", "openings", "colours", "opponents", "game-quality", "tactics", "highlights", "badges", "coach"]

describe("Year in Review", () => {
  it.each(DATASETS)("%s: every chapter is listed and renders with no bad values", (_, data) => {
    const chapters = reviewChapters(data)
    expect(chapters.map((c) => c.id)).toEqual(ALL)
    for (const c of chapters) {
      if (c.status !== "full") expect(c.note, `${c.id} must say why it is ${c.status}`).toBeTruthy()
      if (c.status === "empty") continue
      const Body = CHAPTER_BODY[c.id]
      const html = renderToString(<Body data={data} />)
      expect(html, c.id).not.toMatch(BAD)
    }
    const page = renderToString(<YearReview data={data} shareId={null} onBack={() => {}} />)
    expect(page).not.toMatch(BAD)
    for (const id of ALL) expect(page).toContain(`id="${id}"`)
  })

  it("Hamduk full: openings and the rating chart are unlocked", () => {
    const byId = Object.fromEntries(reviewChapters(hamdukFull).map((c) => [c.id, c]))
    expect(byId.openings.status).toBe("full")
    expect(byId.rating.status).toBe("full")
    expect(byId.tactics.status).toBe("full")
    expect(byId.activity.note).toBeUndefined()
  })

  it("Hamduk starter: chapters needing game records explain why", () => {
    const byId = Object.fromEntries(reviewChapters(hamduk).map((c) => [c.id, c]))
    expect(byId.openings.status).toBe("empty")
    expect(byId.openings.note).toMatch(/full game records.*Hamduk starter wrap/)
    expect(byId.rating.status).toBe("empty")
    expect(byId.tactics.status).toBe("partial")
    expect(byId.activity.note).toBe(`From your last ${starter.games.length} games.`)
  })

  it("game quality says when Stockfish is still running, and why it's missing otherwise", () => {
    const quality = (d: ChessWrapData, e?: "running" | "done") => reviewChapters(d, e).find((c) => c.id === "game-quality")!
    const unanalysed = { ...lichess, playstyle: { ...lichess.playstyle, gamesAnalyzed: 0, realAccuracyGames: 0, realAccuracyAverage: null } }
    expect(quality(unanalysed, "running")).toMatchObject({ status: "partial", note: expect.stringMatching(/Analysing/) })
    expect(quality(unanalysed).note).toMatch(/Stockfish didn't finish/)
    expect(quality(demo).note).toMatch(/sample wrap skips/)
    // Lichess's own analysis shows straight away, labelled as Lichess's.
    expect(quality(lichess)).toMatchObject({ status: "full", note: undefined })
    expect(renderToString(<>{CHAPTER_BODY["game-quality"]({ data: lichess })}</>)).toContain("Lichess computer analysis")
  })

  it("an empty year doesn't crash", () => {
    const data = build([])
    const page = renderToString(<YearReview data={data} shareId={null} onBack={() => {}} />)
    expect(page).not.toMatch(/NaN|Infinity/)
  })
})

describe("coach's plan", () => {
  it("is built from the numbers and links every item to a Hamduk trainer", () => {
    for (const [, data] of DATASETS) {
      const plan = coachPlan(data)
      expect(plan.length).toBeGreaterThan(0)
      expect(plan.length).toBeLessThanOrEqual(4)
      for (const item of plan) {
        const url = new URL(item.href)
        expect(url.hostname).toBe("play.chess.hamduk.com.ng")
        expect(url.searchParams.get("utm_content")).toBe("coach_plan")
        expect(item.why).not.toMatch(BAD)
      }
    }
  })

  it("flags the weakest opening and losses on time", () => {
    const d = (i: number) => new Date(Date.UTC(2026, 0, 1 + i))
    const games = [
      ...Array.from({ length: 8 }, (_, i) => makeGame({ date: d(i), black: `a${i}`, opening: "Sicilian Defense", result: i < 6 ? "win" : "loss" })),
      ...Array.from({ length: 8 }, (_, i) => makeGame({ date: d(20 + i), black: `b${i}`, opening: "French Defense", result: i < 1 ? "win" : "loss", endMethod: "timeout" })),
    ]
    const data = build(games)
    expect(bestAndWorstOpenings(data)).toMatchObject({ best: { name: "Sicilian Defense" }, worst: { name: "French Defense" } })
    const titles = coachPlan(data).map((p) => p.title)
    expect(titles).toContain("Fix your French Defense")
    expect(titles).toContain("Beat the clock")
  })
})
