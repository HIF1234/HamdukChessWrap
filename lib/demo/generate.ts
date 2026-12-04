import { Chess } from "chess.js"
import type { ChessGame, ChessWrapData, EndMethod, GameResult, TimeControl } from "../types"
import { buildWrapData } from "../build-wrap"

/**
 * Builds the sample wrap shown at /w/demo. Deterministic (seeded), and every
 * number goes through the real buildWrapData pipeline from legal chess.js
 * games, so the demo shows exactly what a real wrap looks like.
 * Regenerate with `pnpm demo:generate`.
 */

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const OPENINGS: { name: string; eco: string; moves: string[]; weight: number; as: "white" | "black" | "any" }[] = [
  { name: "Sicilian Defense: Najdorf Variation", eco: "B90", moves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6"], weight: 18, as: "black" },
  { name: "Sicilian Defense: Open", eco: "B54", moves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4"], weight: 14, as: "black" },
  { name: "Italian Game: Giuoco Piano", eco: "C53", moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "c3"], weight: 14, as: "white" },
  { name: "Queen's Gambit Declined", eco: "D37", moves: ["d4", "d5", "c4", "e6", "Nc3", "Nf6"], weight: 9, as: "any" },
  { name: "King's Gambit Accepted", eco: "C33", moves: ["e4", "e5", "f4", "exf4", "Nf3"], weight: 6, as: "white" },
  { name: "French Defense: Advance Variation", eco: "C02", moves: ["e4", "e6", "d4", "d5", "e5", "c5"], weight: 7, as: "any" },
  { name: "Caro-Kann Defense: Classical Variation", eco: "B18", moves: ["e4", "c6", "d4", "d5", "Nc3", "dxe4", "Nxe4", "Bf5"], weight: 6, as: "any" },
  { name: "London System", eco: "D02", moves: ["d4", "d5", "Bf4", "Nf6", "e3", "e6", "Nf3"], weight: 8, as: "white" },
  { name: "Scandinavian Defense: Main Line", eco: "B01", moves: ["e4", "d5", "exd5", "Qxd5", "Nc3", "Qa5"], weight: 5, as: "any" },
  { name: "English Opening: Symmetrical Variation", eco: "A30", moves: ["c4", "c5", "Nc3", "Nc6", "g3"], weight: 4, as: "any" },
]

const OPPONENTS = [
  ["tunde_k", 14], ["ada_plays", 9], ["chidi_gambit", 8], ["lagos_rook", 7], ["zainab64", 6], ["emeka_blitz", 6],
  ["kemi_knight", 5], ["musa_endgame", 5], ["ife_queen", 4], ["bayo_bishop", 4],
] as const

function pickWeighted<T>(r: () => number, items: T[], weight: (t: T) => number): T {
  const total = items.reduce((s, i) => s + weight(i), 0)
  let x = r() * total
  for (const i of items) {
    x -= weight(i)
    if (x <= 0) return i
  }
  return items[items.length - 1]
}

export const DEMO_USERNAME = "Sample player"
export const DEMO_YEAR = 2026
export const DEMO_NOW = new Date("2026-12-01T12:00:00Z")

export function generateDemoGames(seed = 2026): ChessGame[] {
  const r = rng(seed)
  const games: ChessGame[] = []
  const rating: Record<TimeControl, number> = { bullet: 1288, blitz: 1412, rapid: 1475, classical: 1500 }
  const drift: Record<TimeControl, number> = { bullet: 0.04, blitz: 0.16, rapid: 0.06, classical: 0 }
  let named = 0

  for (let day = 0; day < 334; day++) {
    // Busier in some months, a quiet patch in June, a few days off.
    const date = new Date(Date.UTC(DEMO_YEAR, 0, 1 + day))
    const month = date.getUTCMonth()
    if (r() < (month === 5 ? 0.7 : 0.28)) continue
    const count = Math.floor(r() * (month >= 7 && month <= 9 ? 5 : 3)) + 1

    for (let k = 0; k < count; k++) {
      const tc: TimeControl = pickWeighted(r, ["blitz", "bullet", "rapid"] as TimeControl[], (t) =>
        t === "blitz" ? 61 : t === "bullet" ? 24 : 15,
      )
      // Mostly evenings: a night owl
      const hour = r() < 0.58 ? 20 + Math.floor(r() * 4) : 7 + Math.floor(r() * 13)
      const start = new Date(date.getTime() + hour * 3600_000 + Math.floor(r() * 3600) * 1000 + k * 600_000)

      const opening = pickWeighted(r, OPENINGS, (o) => o.weight)
      const userColor = opening.as === "any" ? (r() < 0.5 ? "white" : "black") : opening.as
      const board = new Chess()
      for (const m of opening.moves) board.move(m)

      const targetPlies = 24 + Math.floor(r() * (tc === "bullet" ? 70 : 60))
      let ply = opening.moves.length
      while (ply < targetPlies && !board.isGameOver()) {
        ply++
        const moves = board.moves({ verbose: true })
        const mates = moves.filter((m) => m.san.endsWith("#"))
        const captures = moves.filter((m) => m.captured)
        const checks = moves.filter((m) => m.san.includes("+"))
        const pool = mates.length && r() < 0.9 ? mates : captures.length && r() < 0.45 ? captures : checks.length && r() < 0.25 ? checks : moves
        board.move(pool[Math.floor(r() * pool.length)])
      }

      const userRating = Math.round(rating[tc])
      const oppEntry = r() < 0.3 ? pickWeighted(r, [...OPPONENTS], (o) => o[1]) : null
      const opponent = oppEntry ? oppEntry[0] : `player_${1000 + named++}`
      const opponentRating = Math.max(800, Math.round(userRating + (r() - 0.5) * 300 + (oppEntry?.[0] === "tunde_k" ? 40 : 0)))

      let result: GameResult
      let endMethod: EndMethod
      if (board.isCheckmate()) {
        const loserIsWhite = board.turn() === "w"
        result = loserIsWhite === (userColor === "white") ? "loss" : "win"
        endMethod = "checkmate"
      } else if (board.isDraw()) {
        result = "draw"
        endMethod = board.isStalemate() ? "stalemate" : board.isThreefoldRepetition() ? "repetition" : "insufficient"
      } else {
        const expected = 1 / (1 + 10 ** ((opponentRating - userRating) / 400))
        const x = r()
        result = x < 0.07 ? "draw" : x < 0.07 + expected * 0.93 ? "win" : "loss"
        endMethod =
          result === "draw" ? "agreement" : r() < (tc === "bullet" ? 0.45 : 0.18) ? "timeout" : r() < 0.04 ? "abandoned" : "resignation"
      }

      const delta = result === "draw" ? 0 : Math.round((result === "win" ? 1 : -1) * (6 + r() * 6) + drift[tc] * 4)
      rating[tc] += delta
      const plies = board.history().length
      const secondsPerPly = tc === "bullet" ? 0.9 : tc === "blitz" ? 2.6 : 7
      const pgn = board.pgn()

      games.push({
        id: `demo-${games.length + 1}`,
        date: start,
        white: userColor === "white" ? DEMO_USERNAME : opponent,
        black: userColor === "black" ? DEMO_USERNAME : opponent,
        result,
        timeControl: tc,
        whiteRating: userColor === "white" ? userRating : opponentRating,
        blackRating: userColor === "black" ? userRating : opponentRating,
        moves: "",
        opening: opening.name,
        openingName: opening.name,
        ecoCode: opening.eco,
        termination: endMethod,
        endMethod,
        pgn,
        userColor,
        userRating,
        opponentRating,
        rated: true,
        plies,
        durationSec: Math.round(plies * secondsPerPly + 20),
        gameUrl: "",
        variant: "standard",
        ratingAfter: userRating + delta,
        ratingPool: `chess_${tc}`,
      })
    }
  }
  return games
}

export function generateDemoWrap(): ChessWrapData {
  const games = generateDemoGames()
  const data = buildWrapData(games, {
    username: DEMO_USERNAME,
    platform: "chess.com",
    year: DEMO_YEAR,
    narrationMode: "coach",
    profile: {
      country: "NG",
      joined: new Date("2021-03-14T00:00:00Z"),
      // Made-up passport extras so the sample shows the full card (no photo: it's not a real person)
      extras: {
        membership: "Premium member",
        league: "Crystal",
        followers: 214,
        allTimeGames: 4120,
        bestEver: { rating: 1588, label: "Blitz" },
        puzzleRating: 1934,
        puzzleRace: { name: "Puzzle Rush", score: 31 },
      },
    },
    coverage: {
      source: "full-season",
      gamesInSample: games.length,
      seasonTotalGames: games.length,
      hasPgn: true,
      hasRatingHistory: true,
      note: "Sample data: a made-up player, not a real account.",
    },
    now: DEMO_NOW,
  })
  return { ...data, isDemo: true }
}
