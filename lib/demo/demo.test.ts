import { describe, expect, it } from "vitest"
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { generateDemoWrap } from "./generate"

const FILE = path.join(__dirname, "demo-wrap.json")

// Generating the demo plays ~550 games with chess.js (~40 s), so the normal
// suite checks the committed JSON; `pnpm demo:generate` rewrites it.
const regenerate = Boolean(process.env.GENERATE_DEMO || process.env.CHECK_DEMO)

describe("demo wrap", () => {
  const fresh = regenerate ? JSON.parse(JSON.stringify(generateDemoWrap())) : null
  const committed = JSON.parse(readFileSync(FILE, "utf8"))

  it.runIf(process.env.GENERATE_DEMO || process.env.CHECK_DEMO)("is up to date (run `pnpm demo:generate` after changing the pipeline)", () => {
    if (process.env.GENERATE_DEMO) writeFileSync(FILE, JSON.stringify(fresh))
    expect(JSON.parse(readFileSync(FILE, "utf8"))).toEqual(fresh)
  })

  it("is clearly a sample and has every card's data", () => {
    const fresh = committed
    expect(fresh.isDemo).toBe(true)
    expect(fresh.player.username).toBe("Sample player")
    expect(fresh.player.totalGames).toBeGreaterThan(300)
    expect(fresh.openingFamilies.length).toBeGreaterThanOrEqual(5)
    expect(fresh.rivalryStats.rival.games).toBeGreaterThanOrEqual(3)
    expect(fresh.highlights.every((h: any) => !h.game.gameUrl)).toBe(true)
  })
}, 60_000)
