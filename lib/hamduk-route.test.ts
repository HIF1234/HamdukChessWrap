import { afterEach, describe, expect, it, vi } from "vitest"
import { GET } from "@/app/api/hamduk/[username]/route"
import { fetchHamdukSeason, normalizeHamdukUsername, normalizeHamdukWrapGame, type HamdukStarter } from "./platforms/hamduk"
import { PlatformError } from "./platforms/shared"
import { fakeFetch, fixtureJson, json } from "./test-helpers"
import { generateChessWrap } from "./generate-wrap"

const profile = fixtureJson("hamduk-profile.json")
const page1 = fixtureJson("hamduk-wrap-2026-p1.json")
const page2 = fixtureJson("hamduk-wrap-2026-p2.json")
/** The platform before the wrap endpoint shipped: its HTML 404 page. */
const htmlNotFound = () => new Response("<!DOCTYPE html><html>Not found</html>", { status: 404, headers: { "content-type": "text/html" } })
const call = (username: string) => GET(new Request(`http://x/api/hamduk/${username}`), { params: Promise.resolve({ username }) })

afterEach(() => vi.unstubAllGlobals())

describe("Hamduk usernames", () => {
  it("lowercases and trims; rejects anything the platform can't store", () => {
    expect(normalizeHamdukUsername("  Hamduk_Player_1 ")).toBe("hamduk_player_1")
    expect(normalizeHamdukUsername("@amisu")).toBe("amisu")
    expect(normalizeHamdukUsername("no spaces")).toBeNull()
    expect(normalizeHamdukUsername("../etc")).toBeNull()
    expect(normalizeHamdukUsername("x".repeat(65))).toBeNull()
  })
})

describe("GET /api/hamduk/[username]", () => {
  it("proxies the profile with a cache header, using the lowercased name", async () => {
    const f = fakeFetch({ "https://play.chess.hamduk.com.ng/api/app/v1/profile/": () => json(profile) })
    vi.stubGlobal("fetch", f.impl)
    const res = await call("Hamduk_Player_1")
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toMatch(/s-maxage=600/)
    expect(f.calls).toEqual(["https://play.chess.hamduk.com.ng/api/app/v1/profile/hamduk_player_1"])
    const body = await res.json()
    expect(body.profile.username).toBe(profile.profile.username)
    expect(body.games).toHaveLength(profile.games.length)
  })

  it("turns the platform's 200 + profile:null into a 404", async () => {
    vi.stubGlobal("fetch", fakeFetch({ "https://": () => json(fixtureJson("hamduk-profile-unknown.json")) }).impl)
    expect((await call("nobody_here")).status).toBe(404)
  })

  it("rejects invalid usernames without calling the platform", async () => {
    const f = fakeFetch({})
    vi.stubGlobal("fetch", f.impl)
    expect((await call("bad name!")).status).toBe(404)
    expect(f.calls).toEqual([])
  })

  it("passes 429 through and maps outages to 502", async () => {
    vi.stubGlobal("fetch", fakeFetch({ "https://": () => new Response("slow down", { status: 429 }) }).impl)
    expect((await call("amisu")).status).toBe(429)
    vi.stubGlobal("fetch", fakeFetch({ "https://": () => new Response("oops", { status: 500 }) }).impl)
    expect((await call("amisu")).status).toBe(502)
    vi.stubGlobal("fetch", (async () => { throw new TypeError("network") }) as typeof fetch)
    expect((await call("amisu")).status).toBe(502)
  })
})

describe("fetchHamdukSeason", () => {
  const code = async (p: Promise<unknown>) => p.then(() => null, (e) => (e instanceof PlatformError ? e.code : String(e)))

  it("builds a starter from our route", async () => {
    const f = fakeFetch({ "/api/hamduk/hamduk_player_1?full=1": () => json({ error: "full-unavailable" }, 501), "/api/hamduk/": () => json(profile) })
    const starter = (await fetchHamdukSeason("Hamduk_Player_1", 2026, undefined, f.impl)) as HamdukStarter
    expect(f.calls).toEqual(["/api/hamduk/hamduk_player_1?full=1&year=2026", "/api/hamduk/hamduk_player_1"])
    expect(starter.coverage.source).toBe("recent-sample")
    expect(starter.totals.games).toBe(profile.profile.games_played)
  })

  it("maps route errors to platform errors", async () => {
    expect(await code(fetchHamdukSeason("x y", 2026, undefined, fakeFetch({}).impl))).toBe("not-found")
    expect(await code(fetchHamdukSeason("ghost", 2026, undefined, fakeFetch({}).impl))).toBe("not-found")
    const busy = fakeFetch({ "/": () => json({ error: "rate-limited" }, 429) }).impl
    expect(await code(fetchHamdukSeason("amisu", 2026, undefined, busy))).toBe("rate-limited")
    const empty = { ...profile, profile: { ...profile.profile, games_played: 0, wins: 0, losses: 0, draws: 0 }, games: [] }
    expect(await code(fetchHamdukSeason("amisu", 2026, undefined, fakeFetch({ "/": () => json(empty) }).impl))).toBe("no-games")
  })

  it("generateChessWrap produces a Hamduk starter wrap with profile totals", async () => {
    vi.stubGlobal("fetch", fakeFetch({ "/api/hamduk/": () => json(profile) }).impl)
    const { data } = await generateChessWrap({ username: "hamduk_player_1", platform: "hamduk", year: 2026 })
    expect(data.player.platform).toBe("hamduk")
    expect(data.player.totalGames).toBe(profile.profile.games_played)
    expect(data.hamduk?.rank).toBe(profile.rank)
  })
})

describe("Hamduk display name", () => {
  it("uses the stored lowercase username, not what was typed", async () => {
    vi.stubGlobal("fetch", fakeFetch({ "/api/hamduk/": () => json(profile) }).impl)
    const { data } = await generateChessWrap({ username: " Hamduk_Player_1 ", platform: "hamduk", year: 2026 })
    expect(data.player.username).toBe("hamduk_player_1")
  })
})

describe("full Hamduk wraps (plan §4.3)", () => {
  const fullRoutes = () =>
    fakeFetch({
      "/api/hamduk/hamduk_player_1?full=1&year=2026&cursor=": () => json(page2),
      "/api/hamduk/hamduk_player_1?full=1": () => json(page1),
      "/api/hamduk/": () => json(profile),
    })

  it("follows the cursor through every page and builds a full-season wrap", async () => {
    const f = fullRoutes()
    const full = await fetchHamdukSeason("hamduk_player_1", 2026, undefined, f.impl)
    expect(f.calls).toEqual([
      "/api/hamduk/hamduk_player_1?full=1&year=2026",
      `/api/hamduk/hamduk_player_1?full=1&year=2026&cursor=${page1.nextCursor}`,
    ])
    expect(full.coverage).toMatchObject({ source: "full-season", hasPgn: true, hasRatingHistory: true })
    // 12 games, the aborted one dropped
    expect(full.games).toHaveLength(11)
    expect(full.hamduk?.rank).toBe(7)
    const dates = full.games.map((g) => g.date.getTime())
    expect(dates).toEqual([...dates].sort((a, b) => a - b))
  })

  it("maps one game: colour, result, opening, ratings, clock, links", () => {
    const g = normalizeHamdukWrapGame(page1.games[0], "hamduk_player_1")!
    expect(g).toMatchObject({
      userColor: "white",
      result: "win",
      opening: "Sicilian Defense: Najdorf Variation",
      ecoCode: "B90",
      endMethod: "resignation",
      timeControl: "rapid",
      rated: true,
      gameUrl: `https://play.chess.hamduk.com.ng/play/${page1.games[0].id}`,
    })
    expect(g.ratingAfter).toBe(g.userRating + page1.games[0].white.ratingDelta)
    expect(g.durationSec).toBeGreaterThan(0)
    expect(g.plies).toBe(page1.games[0].ply)
  })

  it("keeps unrated, daily and Chess960 games off the rating line", () => {
    const all = [...page1.games, ...page2.games].map((g) => normalizeHamdukWrapGame(g, "hamduk_player_1"))
    const unrated = all.find((g) => g && g.rated === false)!
    expect(unrated.userRating).toBe(0)
    const daily = all.find((g) => g?.ratingPool === "correspondence")!
    expect(daily.timeControl).toBe("classical")
    expect(daily.durationSec).toBeUndefined()
    expect(all.find((g) => g?.variant === "chess960")).toBeTruthy()
    expect(all.filter((g) => g === null)).toHaveLength(1) // the abort
  })

  it("falls back to the starter wrap when the endpoint isn't live", async () => {
    const f = fakeFetch({ "/api/hamduk/hamduk_player_1?full=1": () => json({ error: "full-unavailable" }, 501), "/api/hamduk/": () => json(profile) })
    const res = await fetchHamdukSeason("hamduk_player_1", 2026, undefined, f.impl)
    expect(res.coverage.source).toBe("recent-sample")
  })

  it("falls back when the year has no public human games", async () => {
    const empty = { ...page1, games: [], nextCursor: null }
    const f = fakeFetch({ "/api/hamduk/hamduk_player_1?full=1": () => json(empty), "/api/hamduk/": () => json(profile) })
    expect((await fetchHamdukSeason("hamduk_player_1", 2026, undefined, f.impl)).coverage.source).toBe("recent-sample")
  })

  it("an unknown player is not-found without a second request", async () => {
    const f = fakeFetch({ "/api/hamduk/": () => json({ error: "not-found" }, 404) })
    const err = await fetchHamdukSeason("ghost", 2026, undefined, f.impl).catch((e) => e)
    expect(err).toBeInstanceOf(PlatformError)
    expect(err.code).toBe("not-found")
    expect(f.calls).toHaveLength(1)
  })

  it("generateChessWrap builds a full Hamduk wrap with openings and a rating line", async () => {
    vi.stubGlobal("fetch", fullRoutes().impl)
    const { data } = await generateChessWrap({ username: "hamduk_player_1", platform: "hamduk", year: 2026 })
    expect(data.coverage.source).toBe("full-season")
    expect(data.player.totalGames).toBe(11)
    expect(data.topOpenings.length).toBeGreaterThan(0)
    expect(data.ratingByTimeControl.some((r) => r.games > 1 && r.start > 0)).toBe(true)
    expect(data.hamduk?.rank).toBe(7)
  })
})

describe("GET /api/hamduk/[username]?full=1", () => {
  const full = (username: string, qs: string) =>
    GET(new Request(`http://x/api/hamduk/${username}?${qs}`), { params: Promise.resolve({ username }) })

  it("proxies a wrap page with year and cursor, cached", async () => {
    const f = fakeFetch({ "https://play.chess.hamduk.com.ng/api/app/v1/wrap/": () => json(page1) })
    vi.stubGlobal("fetch", f.impl)
    const res = await full("Hamduk_Player_1", "full=1&year=2026&cursor=abc_-1")
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toMatch(/s-maxage=600/)
    expect(f.calls).toEqual(["https://play.chess.hamduk.com.ng/api/app/v1/wrap/hamduk_player_1?year=2026&cursor=abc_-1"])
    expect((await res.json()).games).toHaveLength(page1.games.length)
  })

  it("answers 501 while the platform has no wrap endpoint (its HTML 404)", async () => {
    vi.stubGlobal("fetch", fakeFetch({ "https://": htmlNotFound }).impl)
    const res = await full("amisu", "full=1&year=2026")
    expect(res.status).toBe(501)
    expect(res.headers.get("cache-control")).toBe("no-store")
  })

  it("maps profile:null to 404, 429 through, and rejects bad input without calling out", async () => {
    vi.stubGlobal("fetch", fakeFetch({ "https://": () => json({ ...page1, profile: null, games: [] }) }).impl)
    expect((await full("ghost", "full=1&year=2026")).status).toBe(404)
    vi.stubGlobal("fetch", fakeFetch({ "https://": () => new Response("slow", { status: 429 }) }).impl)
    expect((await full("amisu", "full=1&year=2026")).status).toBe(429)
    const f = fakeFetch({})
    vi.stubGlobal("fetch", f.impl)
    expect((await full("amisu", "full=1&year=20x6")).status).toBe(400)
    expect((await full("amisu", "full=1&year=2026&cursor=a/b")).status).toBe(400)
    expect(f.calls).toEqual([])
  })
})
