import { readFileSync } from "node:fs"
import path from "node:path"
import type { ChessGame } from "./types"

export function fixture(name: string): string {
  return readFileSync(path.join(__dirname, "__fixtures__", name), "utf8")
}

export function fixtureJson<T = any>(name: string): T {
  return JSON.parse(fixture(name))
}

/** Minimal synthetic game for focused unit tests. */
export function makeGame(overrides: Partial<ChessGame> & { date: Date }): ChessGame {
  return {
    id: `g-${overrides.date.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    white: "me",
    black: "opp",
    result: "win",
    timeControl: "blitz",
    whiteRating: 1500,
    blackRating: 1500,
    moves: "",
    opening: "Unknown Opening",
    termination: "resignation",
    pgn: "",
    userColor: "white",
    userRating: 1500,
    opponentRating: 1500,
    rated: true,
    variant: "standard",
    ...overrides,
  }
}

/** Fake fetch that serves fixed bodies by URL prefix and records every call. */
export function fakeFetch(routes: Record<string, () => Response>) {
  const calls: string[] = []
  const impl = (async (input: RequestInfo | URL) => {
    const url = String(input)
    calls.push(url)
    const key = Object.keys(routes)
      .sort((a, b) => b.length - a.length)
      .find((k) => url.startsWith(k))
    return key ? routes[key]() : new Response("not found", { status: 404 })
  }) as typeof fetch
  return { impl, calls }
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
