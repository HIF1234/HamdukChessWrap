import { describe, expect, it } from "vitest"
import { renderToString } from "react-dom/server"
import { reviveWrap } from "./wrap-store"
import { buildWrapData } from "./build-wrap"
import { parseLichessNdjson } from "./platforms/lichess"
import { fixture } from "./test-helpers"
import { StoryPlayer } from "@/components/wrap/story-player"
import { YearReview } from "@/components/review/year-review"
import type { ChessWrapData } from "./types"

const V2_ONLY_FIELDS = [
  "schemaVersion",
  "year",
  "generatedAt",
  "dailyActivity",
  "endings",
  "timeOnBoard",
  "mainTimeControl",
  "ratingByTimeControl",
  "openingFamilies",
  "topOpeningLine",
  "gambitStats",
  "totalPlies",
  "coverage",
  "hamduk",
]

/** What a row saved by the v1 app looks like after a JSON round trip through Supabase. */
function v1SavedRow(): any {
  const games = parseLichessNdjson(fixture("lichess-2026.ndjson"), "thibault")
  const built: any = buildWrapData(games, {
    username: "thibault",
    platform: "lichess",
    year: 2026,
    coverage: { source: "full-season", gamesInSample: 0, seasonTotalGames: 0, hasPgn: true, hasRatingHistory: true },
  })
  for (const f of V2_ONLY_FIELDS) delete built[f]
  // v1 linked Lichess highlights to Chess.com
  built.highlights = built.highlights.map((h: any) => ({
    ...h,
    game: { ...h.game, gameUrl: `https://www.chess.com/game/live/${h.game.id}` },
  }))
  return JSON.parse(JSON.stringify(built))
}

/** Both views of a wrap must render from any saved shape, with no NaN or undefined. */
function renderAllSlides(data: ChessWrapData) {
  const story = renderToString(<StoryPlayer data={data} shareId="abc" shareState="ready" onClose={() => {}} onOpenReview={() => {}} />)
  const review = renderToString(<YearReview data={data} shareId="abc" onBack={() => {}} />)
  for (const html of [story, review]) expect(html).not.toMatch(/NaN|undefined|Infinity|Unknown Opening/)
  expect(review).toContain('id="openings"')
}

describe("reviveWrap", () => {
  it("restores dates and fills v2 fields on a wrap saved before schema v2", () => {
    const revived = reviveWrap(v1SavedRow())
    expect(revived.schemaVersion).toBe(2)
    expect(revived.upgradedFrom).toBe(1)
    expect(revived.dateRange.start).toBeInstanceOf(Date)
    expect(revived.ratingProgression[0].date).toBeInstanceOf(Date)
    expect(revived.highlights[0].game.date).toBeInstanceOf(Date)
    expect(revived.ratingByTimeControl.length).toBeGreaterThan(0)
    expect(revived.mainTimeControl).not.toBeNull()
    expect(revived.coverage.note).toBeTruthy()
  })

  it("repairs v1 Lichess highlight links", () => {
    const revived = reviveWrap(v1SavedRow())
    for (const h of revived.highlights) expect(h.game.gameUrl).toBe(`https://lichess.org/${h.game.id}`)
  })

  it("an old saved wrap still renders the Wrap and the Year in Review", () => {
    renderAllSlides(reviveWrap(v1SavedRow()))
  })

  it("a new v2 wrap round-trips through JSON and renders both views", () => {
    const games = parseLichessNdjson(fixture("lichess-2026.ndjson"), "thibault")
    const built = buildWrapData(games, {
      username: "thibault",
      platform: "lichess",
      year: 2026,
      coverage: { source: "full-season", gamesInSample: 0, seasonTotalGames: 0, hasPgn: true, hasRatingHistory: true },
    })
    const revived = reviveWrap(JSON.parse(JSON.stringify(built)))
    expect(revived.upgradedFrom).toBeUndefined()
    expect(revived.dateRange.start.getTime()).toBe(built.dateRange.start.getTime())
    renderAllSlides(revived)
  })
})
