import { afterEach, describe, expect, it, vi } from "vitest"
import { GET } from "@/app/api/hamduk/[username]/route"
import { fetchHamdukSeason, normalizeHamdukUsername } from "./platforms/hamduk"
import { PlatformError } from "./platforms/shared"
import { fakeFetch, fixtureJson, json } from "./test-helpers"
import { generateChessWrap } from "./generate-wrap"

const profile = fixtureJson("hamduk-profile.json")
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
    const f = fakeFetch({ "/api/hamduk/": () => json(profile) })
    const starter = await fetchHamdukSeason("Hamduk_Player_1", 2026, undefined, f.impl)
    expect(f.calls).toEqual(["/api/hamduk/hamduk_player_1"])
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
