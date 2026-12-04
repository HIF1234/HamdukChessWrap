import { describe, expect, it } from "vitest"
import { renderToString } from "react-dom/server"
import { NoGames, daysLeftInYear, inviteText } from "@/components/no-games"
import { seasonArchives } from "./platforms/chesscom"
import { narrationDigest } from "./narration"
import { reviveWrap } from "./wrap-store"
import { readFileSync } from "node:fs"
import path from "node:path"

describe("no games this year", () => {
  it("counts the days left, today included", () => {
    expect(daysLeftInYear(2026, new Date(2026, 11, 4, 15))).toBe(28)
    expect(daysLeftInYear(2026, new Date(2026, 11, 31, 23))).toBe(1)
    expect(daysLeftInYear(2026, new Date(2027, 0, 2))).toBe(0)
  })

  it("points the player to a first game on Hamduk and a WhatsApp invite", () => {
    const html = renderToString(<NoGames username="emptyplayer" platform="chess.com" year={2026} onBack={() => {}} />)
    expect(html).toContain("emptyplayer")
    expect(html.replace(/<!-- -->/g, "")).toContain("emptyplayer</span> on Chess.com")
    expect(html).toContain("utm_content=no_games")
    expect(html).toContain("https://wa.me/?text=")
    expect(inviteText()).toContain("utm_content=invite")
    expect(inviteText()).not.toContain("emptyplayer")
  })
})

describe("chess.com archives for a local-time season", () => {
  const archives = ["2025/11", "2025/12", "2026/01", "2026/06", "2026/12", "2027/01"].map(
    (m) => `https://api.chess.com/pub/player/x/games/${m}`,
  )
  const months = (offset: number) => seasonArchives(archives, 2026, offset).map((u) => u.split("/games/")[1])

  it("adds last December east of UTC (Lagos) and next January west of it", () => {
    expect(months(-60)).toEqual(["2025/12", "2026/01", "2026/06", "2026/12"])
    expect(months(300)).toEqual(["2026/01", "2026/06", "2026/12", "2027/01"])
    expect(months(0)).toEqual(["2026/01", "2026/06", "2026/12"])
  })
})

describe("coach's language", () => {
  it("goes into the digest", () => {
    const demo = { ...reviveWrap(JSON.parse(readFileSync(path.join(__dirname, "demo", "demo-wrap.json"), "utf8"))), isDemo: false }
    expect(narrationDigest(demo, "coach")?.language).toBe("english")
    expect(narrationDigest(demo, "roast", "pidgin")?.language).toBe("pidgin")
  })
})
