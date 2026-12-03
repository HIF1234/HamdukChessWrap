import { describe, expect, it } from "vitest"
import { renderToString } from "react-dom/server"
import { reviveWrap } from "./wrap-store"
import { buildWrapData } from "./build-wrap"
import { parseLichessNdjson } from "./platforms/lichess"
import { fixture } from "./test-helpers"
import { WrapPreview } from "@/components/wrap-preview"
import { IntroSlide } from "@/components/slides/intro-slide"
import { ProfileSlide } from "@/components/slides/profile-slide"
import { JourneySlide } from "@/components/slides/journey-slide"
import { MatchupsSlide } from "@/components/slides/matchups-slide"
import { StatsSlide } from "@/components/slides/stats-slide"
import { ActivitySlide } from "@/components/slides/activity-slide"
import { RivalriesSlide } from "@/components/slides/rivalries-slide"
import { RatingSlide } from "@/components/slides/rating-slide"
import { OpeningSlide } from "@/components/slides/opening-slide"
import { OpeningStyleSlide } from "@/components/slides/opening-style-slide"
import { PlaystyleSlide } from "@/components/slides/playstyle-slide"
import { HabitsSlide } from "@/components/slides/habits-slide"
import { TacticalStatsSlide } from "@/components/slides/tactical-stats-slide"
import { AchievementsSlide } from "@/components/slides/achievements-slide"
import { InsightsSlide } from "@/components/slides/insights-slide"
import { GameQualitySlide } from "@/components/slides/game-quality-slide"
import { HighlightSlide } from "@/components/slides/highlight-slide"
import { CoachingSlide } from "@/components/slides/coaching-slide"
import { ShareSlide } from "@/components/slides/share-slide"
import { YearCardSlide } from "@/components/slides/year-card-slide"
import { RatingGrowthCardSlide } from "@/components/slides/rating-growth-card-slide"
import { PersonalityCardSlide } from "@/components/slides/personality-card-slide"
import { TimeControlsSlide } from "@/components/slides/time-controls-slide"
import { RatingMasterySlide } from "@/components/slides/rating-mastery-slide"
import { RatingGraphSlide } from "@/components/slides/rating-graph-slide"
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

const SLIDES_TAKING_DATA = [
  IntroSlide,
  ProfileSlide,
  JourneySlide,
  MatchupsSlide,
  StatsSlide,
  ActivitySlide,
  RivalriesSlide,
  RatingSlide,
  OpeningSlide,
  OpeningStyleSlide,
  PlaystyleSlide,
  HabitsSlide,
  TacticalStatsSlide,
  AchievementsSlide,
  InsightsSlide,
  GameQualitySlide,
  HighlightSlide,
  CoachingSlide,
  ShareSlide,
  YearCardSlide,
  RatingGrowthCardSlide,
  PersonalityCardSlide,
] as React.ComponentType<any>[]

function renderAllSlides(data: ChessWrapData) {
  for (const Slide of SLIDES_TAKING_DATA) {
    const html = renderToString(<Slide data={data} shareId="abc" />)
    expect(html, Slide.name).not.toMatch(/NaN|undefined|Infinity/)
  }
  renderToString(<TimeControlsSlide timeControlStats={data.timeControlBreakdown} />)
  renderToString(<RatingMasterySlide timeControlStats={data.timeControlBreakdown} ratingGain={0} startRating={0} endRating={0} />)
  renderToString(<RatingGraphSlide ratingProgression={data.ratingProgression} />)
  renderToString(<WrapPreview data={data} shareId="abc" wrapMode="comprehensive" onReset={() => {}} />)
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

  it("an old saved wrap still renders every slide", () => {
    renderAllSlides(reviveWrap(v1SavedRow()))
  })

  it("a new v2 wrap round-trips through JSON and renders every slide", () => {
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
