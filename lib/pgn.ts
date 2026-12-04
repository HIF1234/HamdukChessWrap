import { Chess, type Move } from "chess.js"
import type { ChessGame, EndMethod, PlayQuiz, TacticalStats } from "./types"

/**
 * One chess.js pass per game. Every move count, first-move line and tactical
 * stat in the wrap comes from here, never from regexes over raw PGN text
 * (which also matched header dates, "1..." black move numbers and clock
 * decimals, inflating every count).
 */

export const EMPTY_TACTICAL_STATS: TacticalStats = {
  totalPiecesCaptured: 0,
  totalChecksDelivered: 0,
  enPassantCaptures: 0,
  underpromotions: 0,
  fastestCheckmate: null,
  missedMateInOneByUser: 0,
  missedMateInOneByOpponent: 0,
  stalemateDraws: 0,
  threefoldDraws: 0,
  insufficientMaterialDraws: 0,
  fiftyMoveDraws: 0,
  shortDecisiveGames: 0,
  longestDrawStreak: 0,
  kingsideCastles: 0,
  queensideCastles: 0,
  uncastledGames: 0,
  avgCastlingMove: null,
  avgIsolatedPawns: null,
  avgDoubledPawns: null,
}

const MIDDLEGAME_PLY = 40 // ~move 20: a stable point to snapshot pawn structure
const OPENING_LINE_PLIES = 6 // "1. e4 c5 2. Nf3 d6 3. d4 cxd4"
/**
 * Scanning every position for a missed mate-in-1 generates all legal moves at
 * every ply: ~7 ms a game on desktop, several times that on budget phones. Only
 * the most recent games are scanned; `missedMateGamesChecked` records how many.
 */
export const MISSED_MATE_SCAN_GAMES = 400

export interface ParsedGame {
  plies: number
  history: Move[]
  board: Chess // final position, with history (threefold detection needs it)
}

export function parsePgn(pgn: string | undefined): ParsedGame | null {
  if (!pgn) return null
  const board = new Chess()
  try {
    board.loadPgn(pgn)
  } catch {
    return null
  }
  const history = board.history({ verbose: true })
  return { plies: history.length, history, board }
}

/** "1. e4 c5 2. Nf3 d6" from a list of SAN moves. */
export function formatLine(sans: string[]): string {
  const parts: string[] = []
  for (let i = 0; i < sans.length; i++) {
    if (i % 2 === 0) parts.push(`${i / 2 + 1}. ${sans[i]}`)
    else parts.push(sans[i])
  }
  return parts.join(" ")
}

function countPawnStructure(board: ReturnType<Chess["board"]>, color: "w" | "b") {
  const fileCounts = new Array(8).fill(0)
  for (const row of board) {
    for (const square of row) {
      if (square && square.type === "p" && square.color === color) {
        fileCounts[square.square.charCodeAt(0) - 97]++
      }
    }
  }
  let isolated = 0
  let doubled = 0
  for (let file = 0; file < 8; file++) {
    if (fileCounts[file] === 0) continue
    if (fileCounts[file] > 1) doubled += fileCounts[file] - 1
    const hasNeighbor = (file > 0 && fileCounts[file - 1] > 0) || (file < 7 && fileCounts[file + 1] > 0)
    if (!hasNeighbor) isolated += fileCounts[file]
  }
  return { isolated, doubled }
}

// chess.js annotates mate ("#") on the SAN of each legal move, so this is a string check.
const probe = new Chess()
function hasMateInOne(fen: string): boolean {
  probe.load(fen, { skipValidation: true })
  return probe.moves().some((san) => san.endsWith("#"))
}

export interface PgnPassResult {
  /** Same games, with plies (and refined draw endings) filled in from the real moves. */
  games: ChessGame[]
  tactical: TacticalStats
  /** First OPENING_LINE_PLIES SAN moves per game id (standard games with PGN only). */
  openingLines: Map<string, string[]>
  /** First SAN move per game id. */
  firstMoves: Map<string, string>
  /** Standard games whose PGN parsed. Denominator for per-game tactical rates. */
  gamesParsed: number
  quiz: PlayQuiz
}

// "What do you play here?": positions with the player to move between move 4 and move 10.
const HABIT_FROM_PLY = 6
const HABIT_TO_PLY = 20
const HABIT_MIN_TIMES = 3

const positionKey = (fen: string) => fen.split(" ").slice(0, 4).join(" ")

type HabitTally = { fen: string; ply: number; times: number; moves: Map<string, { san: string; from: string; to: string; count: number }> }

function pickHabit(tally: Map<string, HabitTally>, color: "white" | "black"): PlayQuiz["habit"] {
  let best: HabitTally | null = null
  let bestScore = 0
  for (const t of tally.values()) {
    if (t.times < HABIT_MIN_TIMES) continue
    // Often reached, and the deeper the more personal it is.
    const score = t.times * Math.sqrt(t.ply)
    if (score > bestScore) {
      best = t
      bestScore = score
    }
  }
  if (!best) return undefined
  return {
    fen: best.fen,
    times: best.times,
    moveNumber: Math.floor(best.ply / 2) + 1,
    color,
    moves: [...best.moves.values()].sort((a, b) => b.count - a.count).slice(0, 4),
  }
}

export function isStandard(game: ChessGame): boolean {
  return !game.variant || game.variant === "standard"
}

/**
 * Runs the single chess.js pass. Expects games already sorted ascending by date
 * (the draw-streak stat depends on order). Variant games keep their platform ply
 * count but are left out of tactics and openings.
 */
export function runPgnPass(games: ChessGame[], onProgress?: (done: number, total: number) => void): PgnPassResult {
  const tactical: TacticalStats = { ...EMPTY_TACTICAL_STATS }
  const openingLines = new Map<string, string[]>()
  const firstMoves = new Map<string, string>()
  const out: ChessGame[] = []

  let currentDrawStreak = 0
  let castlingMoveSum = 0
  let castlingMoveCount = 0
  let isolatedPawnSum = 0
  let doubledPawnSum = 0
  let pawnStructureGames = 0
  let gamesParsed = 0
  let mateScanned = 0
  const habits = { white: new Map<string, HabitTally>(), black: new Map<string, HabitTally>() }
  let finisher: PlayQuiz["finisher"]
  // Index of the first game whose positions get the missed-mate scan.
  let scanFrom = 0
  {
    let eligible = 0
    for (let i = games.length - 1; i >= 0; i--) {
      if (isStandard(games[i]) && games[i].pgn) eligible++
      if (eligible === MISSED_MATE_SCAN_GAMES) {
        scanFrom = i
        break
      }
    }
  }

  for (let index = 0; index < games.length; index++) {
    const game = games[index]
    if (onProgress && index % 50 === 0) onProgress(index, games.length)

    if (game.result === "draw") {
      currentDrawStreak++
      tactical.longestDrawStreak = Math.max(tactical.longestDrawStreak, currentDrawStreak)
    } else {
      currentDrawStreak = 0
    }

    const parsed = isStandard(game) ? parsePgn(game.pgn) : null
    if (!parsed || parsed.plies === 0) {
      out.push(game)
      continue
    }

    gamesParsed++
    const { history, board, plies } = parsed
    let endMethod = game.endMethod

    // Lichess reports every non-stalemate draw as "draw"; the final position tells us which kind.
    if (game.result === "draw") {
      if (board.isStalemate()) {
        tactical.stalemateDraws++
        endMethod = "stalemate"
      } else if (board.isThreefoldRepetition()) {
        tactical.threefoldDraws++
        if (endMethod === "agreement" || endMethod === "other" || !endMethod) endMethod = "repetition"
      } else if (board.isInsufficientMaterial()) {
        tactical.insufficientMaterialDraws++
        if (endMethod === "agreement" || endMethod === "other" || !endMethod) endMethod = "insufficient"
      } else if (board.isDraw()) {
        tactical.fiftyMoveDraws++
        if (endMethod === "agreement" || endMethod === "other" || !endMethod) endMethod = "fifty-move"
      }
    }

    out.push({ ...game, plies, moveCount: Math.ceil(plies / 2), endMethod: endMethod as EndMethod | undefined })

    const sans = history.map((m) => m.san)
    openingLines.set(game.id, sans.slice(0, OPENING_LINE_PLIES))
    firstMoves.set(game.id, sans[0])

    const userIsWhite = game.userColor === "white"
    if (plies < 20 && game.result !== "draw") tactical.shortDecisiveGames++

    let userCastled = false
    const scanMates = index >= scanFrom
    if (scanMates) mateScanned++
    for (let i = 0; i < history.length; i++) {
      const move = history[i]
      const movedByUser = (i % 2 === 0) === userIsWhite

      if (movedByUser && i >= HABIT_FROM_PLY && i < HABIT_TO_PLY) {
        const tally = habits[game.userColor]
        const key = positionKey(move.before)
        const t = tally.get(key) ?? { fen: move.before, ply: i, times: 0, moves: new Map() }
        t.times++
        const m = t.moves.get(move.san) ?? { san: move.san, from: move.from, to: move.to, count: 0 }
        m.count++
        t.moves.set(move.san, m)
        tally.set(key, t)
      }

      if (scanMates && !move.san.endsWith("#") && hasMateInOne(move.before)) {
        if (movedByUser) tactical.missedMateInOneByUser++
        else tactical.missedMateInOneByOpponent++
      }

      if (move.captured) tactical.totalPiecesCaptured++
      if (move.flags.includes("e")) tactical.enPassantCaptures++
      if (move.promotion && move.promotion !== "q") tactical.underpromotions++
      if (movedByUser && (move.san.includes("+") || move.san.endsWith("#"))) tactical.totalChecksDelivered++

      if (movedByUser && (move.flags.includes("k") || move.flags.includes("q"))) {
        userCastled = true
        if (move.flags.includes("k")) tactical.kingsideCastles++
        else tactical.queensideCastles++
        castlingMoveSum += Math.floor(i / 2) + 1
        castlingMoveCount++
      }
    }
    if (!userCastled) tactical.uncastledGames++

    const snapshotPly = Math.min(MIDDLEGAME_PLY, history.length) - 1
    const snapshot = new Chess(history[snapshotPly].after)
    const { isolated, doubled } = countPawnStructure(snapshot.board(), userIsWhite ? "w" : "b")
    isolatedPawnSum += isolated
    doubledPawnSum += doubled
    pawnStructureGames++

    if (game.result === "win" && history[history.length - 1].san.endsWith("#")) {
      const moves = Math.ceil(plies / 2)
      if (!tactical.fastestCheckmate || moves < tactical.fastestCheckmate.moves) {
        tactical.fastestCheckmate = { moves, gameId: game.id }
      }
      // Games are oldest first, so later ones replace earlier ones: the most recent mate wins,
      // unless it has several mating moves and an earlier one had a single clear answer.
      const last = history[history.length - 1]
      probe.load(last.before)
      const answers = probe
        .moves({ verbose: true })
        .filter((m) => m.san.endsWith("#"))
        .map((m) => m.from + m.to)
      const clear = new Set(answers).size <= 2
      if (clear || !finisher || finisher.answers.length > 2) finisher = {
        fen: last.before,
        color: game.userColor,
        answers: [...new Set(answers)],
        played: last.san,
        opponent: game.userColor === "white" ? game.black : game.white,
        date: game.date.toISOString(),
        moveNumber: Math.floor((history.length - 1) / 2) + 1,
        url: game.gameUrl,
      }
    }
  }

  const round1 = (n: number) => Math.round(n * 10) / 10
  tactical.avgCastlingMove = castlingMoveCount > 0 ? round1(castlingMoveSum / castlingMoveCount) : null
  tactical.avgIsolatedPawns = pawnStructureGames > 0 ? round1(isolatedPawnSum / pawnStructureGames) : null
  tactical.avgDoubledPawns = pawnStructureGames > 0 ? round1(doubledPawnSum / pawnStructureGames) : null
  tactical.missedMateGamesChecked = mateScanned
  onProgress?.(games.length, games.length)

  // The habit position comes from the colour they reached their most-repeated spot with.
  const asWhite = pickHabit(habits.white, "white")
  const asBlack = pickHabit(habits.black, "black")
  const habit = !asWhite ? asBlack : !asBlack ? asWhite : asWhite.times >= asBlack.times ? asWhite : asBlack

  return { games: out, tactical, openingLines, firstMoves, gamesParsed, quiz: { habit, finisher } }
}
