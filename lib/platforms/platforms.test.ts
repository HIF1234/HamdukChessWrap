import { describe, expect, it } from "vitest"
import { Chess } from "chess.js"
import { fakeFetch, fixture, fixtureJson, json } from "../test-helpers"
import { fetchChessComSeason, normalizeChessComGame, type ChessComGame } from "./chesscom"
import { LICHESS_MAX_GAMES, fetchLichessSeason, parseLichessNdjson } from "./lichess"
import { hamdukTimeControl, normalizeHamdukProfile, type HamdukProfileResponse } from "./hamduk"
import { PlatformError } from "./shared"
import type { ChessGame } from "../types"

const isAscending = (games: ChessGame[]) => games.every((g, i) => i === 0 || games[i - 1].date <= g.date)

const chessComRaw = fixtureJson<{ games: ChessComGame[] }>("chesscom-2026-01.json").games
const lichessText = fixture("lichess-2026.ndjson")

function chessComRoutes(extra: Record<string, () => Response> = {}) {
  return fakeFetch({
    "https://api.chess.com/pub/player/hikaru/games/archives": () => json(fixtureJson("chesscom-archives.json")),
    "https://api.chess.com/pub/player/hikaru/games/2026/01": () => json({ games: chessComRaw }),
    "https://api.chess.com/pub/player/hikaru/games/": () => json({ games: [] }),
    "https://api.chess.com/pub/player/hikaru": () =>
      json({ country: "https://api.chess.com/pub/country/US", title: "GM", joined: 1389043258 }),
    ...extra,
  })
}

describe("Chess.com", () => {
  it("takes result and ending from the result codes, not from PGN text", () => {
    const byCodes = (w: string, b: string) =>
      normalizeChessComGame(chessComRaw.find((g) => g.white.result === w && g.black.result === b)!, "hikaru")!

    // Draw by timeout vs insufficient material: the old `pgn.includes("1-0")` check got these wrong.
    expect(byCodes("timevsinsufficient", "timevsinsufficient")).toMatchObject({
      result: "draw",
      endMethod: "timeout-vs-insufficient",
    })
    expect(byCodes("repetition", "repetition")).toMatchObject({ result: "draw", endMethod: "repetition" })
    expect(byCodes("stalemate", "stalemate")).toMatchObject({ result: "draw", endMethod: "stalemate" })
    expect(byCodes("agreed", "agreed")).toMatchObject({ result: "draw", endMethod: "agreement" })
    expect(byCodes("insufficient", "insufficient")).toMatchObject({ result: "draw", endMethod: "insufficient" })

    const abandoned = byCodes("abandoned", "win")
    const userIsWhite = abandoned.userColor === "white"
    expect(abandoned).toMatchObject({ result: userIsWhite ? "loss" : "win", endMethod: "abandoned" })

    const timeoutWin = byCodes("win", "timeout")
    expect(timeoutWin.endMethod).toBe("timeout")
    expect(byCodes("win", "checkmated").endMethod).toBe("checkmate")
    expect(byCodes("win", "resigned").endMethod).toBe("resignation")
  })

  it("links each game to its own Chess.com URL and measures real duration", () => {
    const game = normalizeChessComGame(chessComRaw[0], "Hikaru")!
    expect(game.gameUrl).toBe(chessComRaw[0].url)
    expect(game.gameUrl).toMatch(/^https:\/\/www\.chess\.com\/game\/live\/\d+$/)
    expect(game.durationSec).toBeGreaterThan(0)
    expect(game.durationSec).toBeLessThan(30 * 60) // blitz/bullet
    expect(game.variant).toBe("standard")
  })

  it("names openings from the game's ECOUrl instead of the lossy ECO table", () => {
    const game = normalizeChessComGame(chessComRaw[0], "hikaru")!
    // ECOUrl: .../Indian-Game-Yusupov-Rubinstein-System-3...c5-4.Bd3-Nc6-5.O-O
    expect(game.opening).toBe("Indian Game: Yusupov Rubinstein System")
  })

  it("fetches the archive list once, then only that year's months, serially", async () => {
    const { impl, calls } = chessComRoutes()
    const res = await fetchChessComSeason("Hikaru", 2026, undefined, impl)

    expect(calls.filter((c) => c === "https://api.chess.com/pub/player/hikaru")).toHaveLength(1)
    expect(calls.filter((c) => c.includes("/games/archives"))).toHaveLength(1)
    const monthCalls = calls.filter((c) => /\/games\/\d{4}\/\d{2}$/.test(c))
    expect(monthCalls.every((c) => c.includes("/games/2026/") || c.endsWith("/games/2027/01"))).toBe(true)
    expect(monthCalls.some((c) => c.includes("/2025/"))).toBe(false)

    expect(res.games.length).toBe(chessComRaw.length)
    expect(isAscending(res.games)).toBe(true)
    expect(res.profile).toMatchObject({ country: "US", title: "GM" })
  })

  it("reads passport extras from the profile and the stats page, and survives a missing stats page", async () => {
    const { impl } = chessComRoutes({
      "https://api.chess.com/pub/player/hikaru": () =>
        json({ country: "https://api.chess.com/pub/country/NG", status: "premium", league: "Crystal", followers: 12, is_streamer: false, avatar: "https://images.chesscomfiles.com/a.png", joined: 1389043258 }),
      "https://api.chess.com/pub/player/hikaru/stats": () =>
        json({
          chess_blitz: { best: { rating: 1600 }, record: { win: 10, loss: 5, draw: 1 } },
          chess_rapid: { best: { rating: 1700 }, record: { win: 3, loss: 2, draw: 0 } },
          tactics: { highest: { rating: 2100 } },
          puzzle_rush: { best: { score: 27 } },
        }),
    })
    const res = await fetchChessComSeason("hikaru", 2026, undefined, impl)
    expect(res.profile.extras).toMatchObject({
      membership: "Premium member",
      league: "Crystal",
      followers: 12,
      avatar: "https://images.chesscomfiles.com/a.png",
      allTimeGames: 21,
      bestEver: { rating: 1700, label: "Rapid" },
      puzzleRating: 2100,
      puzzleRace: { name: "Puzzle Rush", score: 27 },
    })
    const bare = await fetchChessComSeason("hikaru", 2026, undefined, chessComRoutes({ "https://api.chess.com/pub/player/hikaru/stats": () => new Response("", { status: 500 }) }).impl)
    expect(bare.games.length).toBeGreaterThan(0)
  })

  it("sorts games ascending even when the API hands them over out of order", async () => {
    const { impl } = chessComRoutes({
      "https://api.chess.com/pub/player/hikaru/games/2026/01": () => json({ games: [...chessComRaw].reverse() }),
    })
    const res = await fetchChessComSeason("hikaru", 2026, undefined, impl)
    expect(isAscending(res.games)).toBe(true)
  })

  it("reports a missing user as not-found", async () => {
    const { impl } = fakeFetch({ "https://api.chess.com/pub/player/": () => json({ code: 0 }, 404) })
    await expect(fetchChessComSeason("nobody", 2026, undefined, impl)).rejects.toMatchObject({ code: "not-found" })
  })
})

describe("Lichess", () => {
  it("sorts ascending even though the export arrives newest first", () => {
    const newestFirst = lichessText.trim().split("\n").reverse().join("\n")
    const games = parseLichessNdjson(newestFirst, "thibault")
    expect(isAscending(games)).toBe(true)
    // The "current" rating is the last game's, i.e. the newest
    const newest = Math.max(...games.map((g) => g.date.getTime()))
    expect(games[games.length - 1].date.getTime()).toBe(newest)
  })

  it("drops games that never started and keeps variants flagged", () => {
    const games = parseLichessNdjson(lichessText, "thibault")
    const rawCount = lichessText.trim().split("\n").length
    expect(games.length).toBe(rawCount - 1) // one noStart
    expect(games.some((g) => g.variant === "threeCheck")).toBe(true)
  })

  it("links to lichess.org, names computer and anonymous opponents, and maps statuses", () => {
    const games = parseLichessNdjson(lichessText, "thibault")
    for (const g of games) expect(g.gameUrl).toBe(`https://lichess.org/${g.id}`)

    const vsAi = games.find((g) => g.id === "Gv4t2R0o")!
    expect(vsAi.white).toBe("Stockfish level 1")
    expect(vsAi).toMatchObject({ result: "loss", endMethod: "timeout" })

    const vsAnon = games.find((g) => g.id === "vjaq1aRi")!
    expect(vsAnon.white).toBe("Anonymous")
    expect(vsAnon.openingName).toBe("Sicilian Defense: Morphy Gambit")
    expect(vsAnon.durationSec).toBe(Math.round((1768060647521 - 1768059860785) / 1000))
  })

  it("streams the export with progress and flags when the cap is hit", async () => {
    const line = lichessText.trim().split("\n")[0]
    const body = Array.from({ length: LICHESS_MAX_GAMES }, () => line).join("\n") + "\n"
    const progress: number[] = []
    const { impl, calls } = fakeFetch({
      "https://lichess.org/api/user/": () =>
        json({ id: "thibault", createdAt: 1290415680000, profile: { flag: "FR" }, patron: true, count: { all: 900 }, playTime: { total: 7200 }, perfs: { puzzle: { rating: 1800, games: 40 }, storm: { score: 33 } } }),
      "https://lichess.org/api/games/user/": () => new Response(body),
    })
    const res = await fetchLichessSeason("thibault", 2026, (p) => progress.push(p.gamesSoFar), impl)
    expect(res.profile.extras).toMatchObject({ membership: "Lichess Patron", allTimeGames: 900, hoursAllTime: 2, puzzleRating: 1800, puzzleRace: { name: "Puzzle Storm", score: 33 } })

    expect(res.coverage.capped).toBe(true)
    expect(res.coverage.note).toMatch(/2,000/)
    expect(progress.length).toBeGreaterThan(10)
    const gamesCall = calls.find((c) => c.includes("/api/games/user/"))!
    expect(gamesCall).toContain(`max=${LICHESS_MAX_GAMES}`)
    expect(gamesCall).toContain("opening=true")
  })

  it("reports a missing user as not-found", async () => {
    const { impl } = fakeFetch({ "https://lichess.org/api/user/": () => new Response("", { status: 404 }) })
    await expect(fetchLichessSeason("nobody", 2026, undefined, impl)).rejects.toBeInstanceOf(PlatformError)
  })
})

describe("Hamduk Chess (starter wrap from the profile endpoint)", () => {
  const body = fixtureJson<HamdukProfileResponse>("hamduk-profile.json")

  it("normalises the last-20 sample, sorted ascending, with platform links", () => {
    const res = normalizeHamdukProfile(body, 2026)!
    expect(isAscending(res.games)).toBe(true)
    expect(res.games.length).toBeGreaterThan(0)
    for (const g of res.games) {
      expect(g.gameUrl).toBe(`https://play.chess.hamduk.com.ng/play/${g.id}`)
      expect(g.userRating).toBe(0) // unknown per game; rating stats must skip it
    }
    expect(res.totals.games).toBe(body.profile!.games_played)
    expect(res.coverage).toMatchObject({ source: "recent-sample", hasPgn: false, hasRatingHistory: false })
    expect(res.hamduk?.rank).toBe(body.rank)
  })

  it("maps flag to timeout and ignores implausible durations (a game left open overnight)", () => {
    const res = normalizeHamdukProfile(body, 2026)!
    const flagged = res.games.find((g) => g.endMethod === "timeout")!
    expect(flagged).toBeDefined()
    expect(flagged.durationSec).toBeUndefined() // created 20:06, ended 06:13 next day
  })

  it("returns null for an unknown username (the API answers 200 with profile: null)", () => {
    expect(normalizeHamdukProfile(fixtureJson("hamduk-profile-unknown.json"), 2026)).toBeNull()
  })

  it("maps the platform's time controls", () => {
    expect(hamdukTimeControl("1+0")).toBe("bullet")
    expect(hamdukTimeControl("3+2")).toBe("blitz")
    expect(hamdukTimeControl("15+10")).toBe("rapid")
    expect(hamdukTimeControl("30+0")).toBe("classical")
  })
})

describe("move counts come from chess.js", () => {
  it("Chess.com fixture PGNs parse, and the old regex overcounted them", () => {
    for (const raw of chessComRaw) {
      const board = new Chess()
      board.loadPgn(raw.pgn!)
      const plies = board.history().length
      const oldRegexCount = (raw.pgn!.match(/\d+\./g) || []).length
      // headers ("2026.01.01"), "1..." black numbers and clock decimals all matched
      expect(oldRegexCount).toBeGreaterThan(Math.ceil(plies / 2))
    }
  })
})
