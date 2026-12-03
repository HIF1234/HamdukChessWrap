import { afterEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"
import path from "node:path"
import { loadSavedWrap, shareMeta } from "./wrap-server"
import { reviveWrap } from "./wrap-store"
import { fakeFetch, json } from "./test-helpers"

const demoRaw = JSON.parse(readFileSync(path.join(__dirname, "demo", "demo-wrap.json"), "utf8"))
const ID = "a827c10d-c8dc-4a32-ad95-cdb8828e6c27"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe("loadSavedWrap", () => {
  const withEnv = () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example")
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon")
  }

  it("reads one wrap through get_chess_wrap and revives it", async () => {
    withEnv()
    const f = fakeFetch({ "https://db.example/rest/v1/rpc/get_chess_wrap": () => json([{ id: ID, data: demoRaw }]) })
    vi.stubGlobal("fetch", f.impl)
    const wrap = await loadSavedWrap(ID)
    expect(f.calls).toEqual(["https://db.example/rest/v1/rpc/get_chess_wrap"])
    expect(wrap?.data.dateRange.start).toBeInstanceOf(Date)
    expect(wrap?.raw).toEqual(demoRaw)
  })

  it("returns null for a bad id without calling the database, an unknown id, or an outage", async () => {
    withEnv()
    const f = fakeFetch({ "https://db.example/": () => json([]) })
    vi.stubGlobal("fetch", f.impl)
    expect(await loadSavedWrap("not-a-uuid")).toBeNull()
    expect(f.calls).toEqual([])
    expect(await loadSavedWrap("00000000-0000-4000-8000-000000000000")).toBeNull()
    vi.stubGlobal("fetch", fakeFetch({ "https://db.example/": () => new Response("down", { status: 503 }) }).impl)
    expect(await loadSavedWrap("00000000-0000-4000-8000-000000000001")).toBeNull()
  })

  it("returns null when Supabase isn't configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "")
    expect(await loadSavedWrap(ID)).toBeNull()
  })
})

describe("shareMeta", () => {
  it("names the player, the persona and the headline numbers", () => {
    const meta = shareMeta(reviveWrap(demoRaw))
    expect(meta.title).toBe("Sample player's Chess Wrap 2026")
    expect(meta.description).toMatch(/503 games/)
    expect(meta.description).toMatch(/win rate/)
    expect(meta.description).not.toMatch(/NaN|undefined/)
  })
})
