import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import path from "node:path"
import { renderToString } from "react-dom/server"
import { buildWrapData, type BuildContext } from "./build-wrap"
import { buildCards, summaryModel, type Card } from "./cards"
import { personalityOf, personalityTraits, PERSONALITY_IDS } from "./personality"
import { HAMDUK_BOTS, hamdukUrl, nearestBot, playBotUrl, strongestFreeBot } from "./hamduk"
import { fixture, fixtureJson, makeGame } from "./test-helpers"
import { normalizeChessComGame, type ChessComGame } from "./platforms/chesscom"
import { parseLichessNdjson } from "./platforms/lichess"
import { normalizeHamdukProfile } from "./platforms/hamduk"
import { sortAscending } from "./platforms/shared"
import { reviveWrap } from "./wrap-store"
import type { ChessGame, ChessWrapData } from "./types"
import { CardView, type CardActions } from "@/components/wrap/card-views"
import { StoryPlayer } from "@/components/wrap/story-player"

const NOW = new Date("2026-12-02T12:00:00Z")
const coverage: BuildContext["coverage"] = {
  source: "full-season",
  gamesInSample: 0,
  seasonTotalGames: 0,
  hasPgn: true,
  hasRatingHistory: true,
}
const build = (games: ChessGame[], extra: Partial<BuildContext> = {}) =>
  buildWrapData(games, { username: "me", platform: "chess.com", year: 2026, coverage, now: NOW, ...extra })

const chessCom = build(
  sortAscending(
    fixtureJson<{ games: ChessComGame[] }>("chesscom-2026-01.json")
      .games.map((g) => normalizeChessComGame(g, "hikaru"))
      .filter((g): g is ChessGame => g !== null),
  ),
  { username: "hikaru" },
)
const lichess = build(parseLichessNdjson(fixture("lichess-2026.ndjson"), "thibault"), {
  username: "thibault",
  platform: "lichess",
})
const starter = normalizeHamdukProfile(fixtureJson("hamduk-profile.json"), 2026)!
const hamduk = build(starter.games, {
  platform: "hamduk",
  username: "hamduk_player_1",
  coverage: starter.coverage,
  totals: starter.totals,
  hamduk: starter.hamduk,
})
const demo = reviveWrap(JSON.parse(readFileSync(path.join(__dirname, "demo", "demo-wrap.json"), "utf8")))
const roast = (d: ChessWrapData): ChessWrapData => ({ ...d, aiInsights: { ...d.aiInsights, roastMode: "You hang pieces like laundry." } })

const DATASETS: [string, ChessWrapData][] = [
  ["Chess.com", chessCom],
  ["Lichess", lichess],
  ["Hamduk starter", hamduk],
  ["demo", demo],
  ["demo (roast)", roast(demo)],
]

const actions: CardActions = {
  onShare: () => {},
  onDownload: () => {},
  onReplay: () => {},
  onReview: () => {},
  shareLabel: "Share",
}
const BAD = /NaN|undefined|Infinity|Unknown Opening|\[object Object\]|null/

const ids = (cards: Card[]) => cards.map((c) => c.id)

describe("cards", () => {
  it.each(DATASETS)("%s: every card renders with no NaN, undefined or Unknown Opening", (_, data) => {
    const cards = buildCards(data)
    expect(cards[0].id).toBe("intro")
    expect(ids(cards).slice(-3)).toEqual(["bot-twin", "summary", "outro"])
    for (const card of cards) {
      const { theme, ...content } = card
      expect(JSON.stringify(content), card.id).not.toMatch(BAD)
      const html = renderToString(<CardView card={card} actions={actions} />)
      expect(html, card.id).not.toMatch(/NaN|undefined|Infinity|Unknown Opening/)
    }
  })

  it.each(DATASETS)("%s: the story player renders", (_, data) => {
    const html = renderToString(
      <StoryPlayer data={data} shareId={null} shareState="saving" onClose={() => {}} onOpenReview={() => {}} />,
    )
    expect(html.replaceAll("<!-- -->", "")).toMatch(/Card 1 of \d+: Your year is ready/)
  })

  it("the demo shows the full story", () => {
    expect(ids(buildCards(demo))).toEqual([
      "intro",
      "passport",
      "games",
      "sound",
      "top-openings",
      "top-opening",
      "your-move",
      "colours",
      "rating",
      "when",
      "rival",
      "scalp",
      "finish-it",
      "streaks",
      "endings",
      "personality",
      "bot-twin",
      "summary",
      "outro",
    ])
  })

  it("hides cards whose data is thin instead of showing zeros", () => {
    const games = Array.from({ length: 4 }, (_, i) =>
      makeGame({ date: new Date(Date.UTC(2026, 2, i + 1)), black: `opp${i}`, result: i % 2 ? "loss" : "draw" }),
    )
    const cards = ids(buildCards(build(games)))
    for (const hidden of ["top-openings", "top-opening", "rating", "when", "rival", "endings", "scalp", "hamduk-rank"]) {
      expect(cards).not.toContain(hidden)
    }
    expect(cards).toContain("personality")
    expect(cards).toContain("summary")
  })

  it("Hamduk starter: shows the leaderboard rank and labels the sample", () => {
    const cards = buildCards(hamduk)
    const rank = cards.find((c) => c.id === "hamduk-rank")
    expect(rank).toBeDefined()
    expect(cards.some((c) => c.footnote === `From your last ${starter.games.length} games`)).toBe(true)
    // No PGN on the starter profile: no opening cards
    expect(ids(cards)).not.toContain("top-opening")
    const outro = cards.at(-1)!
    expect(outro.id === "outro" && outro.detail).toMatch(/Play your next game/)
  })

  it("never links demo games", () => {
    const scalp = buildCards(demo).find((c) => c.id === "scalp")
    expect(scalp && "url" in scalp ? scalp.url : undefined).toBeUndefined()
  })

  it("roast mode changes the copy, not the numbers", () => {
    const coach = buildCards(demo)
    const roasted = buildCards(roast(demo))
    expect(ids(roasted)).toEqual(ids(coach))
    const g1 = coach.find((c) => c.id === "games")!
    const g2 = roasted.find((c) => c.id === "games")!
    expect(g1.id === "games" && g2.id === "games" && g1.games === g2.games && g1.headline !== g2.headline).toBe(true)
  })

  it("the summary model has four stats and only real openings", () => {
    for (const [, data] of DATASETS) {
      const s = summaryModel(data)
      expect(s.stats).toHaveLength(4)
      expect(s.list.length).toBeGreaterThan(0)
      expect(JSON.stringify(s)).not.toMatch(BAD)
    }
    expect(summaryModel(demo).listTitle).toBe("Top openings")
    expect(summaryModel(demo).isDemo).toBe(true)
  })
})

describe("top opponents", () => {
  it("ranks named opponents by games and skips Anonymous and the computer", () => {
    const d = (i: number) => new Date(Date.UTC(2026, 0, 1 + i))
    const games = [
      ...Array.from({ length: 4 }, (_, i) => makeGame({ date: d(i), black: "ada", result: "win" })),
      ...Array.from({ length: 2 }, (_, i) => makeGame({ date: d(10 + i), black: "tunde", result: "loss" })),
      ...Array.from({ length: 9 }, (_, i) => makeGame({ date: d(20 + i), black: "Anonymous" })),
      ...Array.from({ length: 9 }, (_, i) => makeGame({ date: d(40 + i), black: "Stockfish level 3" })),
    ]
    const top = build(games).topOpponents!
    expect(top.map((o) => o.name)).toEqual(["ada", "tunde"])
    expect(top[0]).toMatchObject({ games: 4, wins: 4, losses: 0, draws: 0 })
  })
})

describe("personality", () => {
  it("every fixture gets a personality from the list, with a stated reason", () => {
    for (const [, data] of DATASETS) {
      const p = personalityOf(data)
      expect(PERSONALITY_IDS).toContain(p.id)
      expect(p.reason.length).toBeGreaterThan(10)
      expect(p.reason).not.toMatch(BAD)
    }
  })

  it("a bullet player who wins on time is the Agbero Hustler", () => {
    const games = Array.from({ length: 40 }, (_, i) =>
      makeGame({
        date: new Date(Date.UTC(2026, 0, 1 + i, 14)),
        black: `opp${i % 7}`,
        timeControl: "bullet",
        result: i % 3 === 0 ? "loss" : "win",
        endMethod: i % 3 === 0 ? "resignation" : "timeout",
      }),
    )
    const data = build(games)
    expect(personalityTraits(data).bulletShare).toBe(1)
    expect(personalityOf(data).id).toBe("agbero_hustler")
  })
})

describe("Hamduk bots and links", () => {
  it("nearestBot picks the closest rating, ties going down", () => {
    expect(nearestBot(0).id).toBe("army_legend")
    expect(nearestBot(1290).name).toBe("Baba Ijebu")
    expect(nearestBot(1300).name).toBe("Baba Ijebu")
    expect(nearestBot(1475).name).toBe("Mama Cass")
    expect(nearestBot(4000).name).toBe("Naija Legend")
    expect(strongestFreeBot().name).toBe("Mama Cass")
    expect(HAMDUK_BOTS).toHaveLength(13)
  })

  it("a Plus twin comes with a free warm-up bot", () => {
    const twin = buildCards(chessCom).find((c) => c.id === "bot-twin")!
    if (twin.id !== "bot-twin") throw new Error()
    if (twin.bot.tier === "plus") expect(twin.warmUp?.tier).toBe("free")
    else expect(twin.warmUp).toBeUndefined()
  })

  it("every outbound link carries the UTM tags", () => {
    const url = new URL(playBotUrl(nearestBot(1500)))
    expect(url.origin).toBe("https://play.chess.hamduk.com.ng")
    expect(url.pathname).toBe("/play/bot")
    expect(Object.fromEntries(url.searchParams)).toEqual({
      bot: "mama_cass",
      utm_source: "chesswrap",
      utm_medium: "wrap",
      utm_campaign: "wrap2026",
      utm_content: "bot_twin",
    })
    expect(new URL(hamdukUrl("/", "outro")).searchParams.get("utm_content")).toBe("outro")
  })
})

describe("real-account fixes", () => {
  it("groups gambit Accepted/Declined into one family", async () => {
    const { openingGroup } = await import("./openings")
    expect(openingGroup("King's Gambit Accepted: Fischer Defense")).toBe("King's Gambit")
    expect(openingGroup("Queen's Gambit Declined")).toBe("Queen's Gambit")
    expect(openingGroup("Sicilian Defense: Najdorf Variation")).toBe("Sicilian Defense")
  })

  it("calls Chess.com's correspondence games Daily, not Classical", () => {
    const games = Array.from({ length: 12 }, (_, i) =>
      makeGame({ date: new Date(Date.UTC(2026, 0, 1 + i)), black: `o${i}`, timeControl: "classical", ratingPool: "chess_daily" }),
    )
    const data = build(games)
    const sound = buildCards(data).find((c) => c.id === "sound")!
    expect(sound.id === "sound" && sound.headline).toMatch(/^Daily was your sound/)
    expect(JSON.stringify(buildCards(data))).not.toMatch(/Classical|classical\./)
    const lichessData = { ...data, player: { ...data.player, platform: "lichess" as const } }
    expect(JSON.stringify(buildCards(lichessData))).toMatch(/Classical/)
  })

  it("hides hours on the summary card when most games had no clock", () => {
    const games = Array.from({ length: 10 }, (_, i) =>
      makeGame({ date: new Date(Date.UTC(2026, 0, 1 + i)), black: `o${i}`, durationSec: i < 2 ? 7200 : undefined }),
    )
    const s = summaryModel(build(games))
    expect(s.stats.map((x) => x.label)).not.toContain("Hours played")
  })
})
