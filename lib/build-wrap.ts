import type {
  AIInsights,
  Achievement,
  ActivityStats,
  ChessGame,
  ChessWrapData,
  ColorStats,
  DailyActivity,
  DataCoverage,
  EndingsBreakdown,
  FirstMoveStat,
  GambitStats,
  HighlightGame,
  MonthlyActivity,
  OpeningStats,
  Platform,
  PlayHabits,
  PlayerStats,
  PlaystyleAnalysis,
  RatingProgression,
  RivalryStats,
  TacticalStats,
  TimeControl,
  TimeControlRatingStats,
  TimeControlDetail,
  TimeControlStats,
  TrainingPlan,
} from "./types"
import { formatLine, isStandard, runPgnPass } from "./pgn"
import { gambitKind, isKnownOpening, openingGroup } from "./openings"
import type { PlayerProfile } from "./platforms/shared"

/**
 * Pure aggregation: games in, wrap data out. No fetching, no engine, no
 * Supabase, so every number here is unit-testable against fixtures.
 * Engine-based game quality is patched in afterwards by the orchestrator.
 */

export interface BuildContext {
  username: string
  platform: Platform
  year: number
  narrationMode?: "coach" | "roast" | "neutral"
  profile?: PlayerProfile
  coverage: DataCoverage
  /** Hamduk starter wraps: headline totals come from the profile, not the 20-game sample. */
  totals?: { games: number; wins: number; losses: number; draws: number; rating: number }
  hamduk?: { rank: number | null; profileUrl: string }
  /** Injected for deterministic tests. */
  now?: Date
}

const TIME_CONTROLS: TimeControl[] = ["bullet", "blitz", "rapid", "classical"]
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const NEMESIS_MIN_GAMES = 3
const MILESTONE_THRESHOLDS = [100, 250, 500, 1000, 1500, 2000, 5000, 10000]

const round1 = (n: number) => Math.round(n * 10) / 10
const pct = (part: number, whole: number) => (whole > 0 ? round1((part / whole) * 100) : 0)

/** YYYY-MM-DD in the player's local time. */
export function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function dayNumber(key: string): number {
  const [y, m, d] = key.split("-").map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000)
}

export function opponentOf(game: ChessGame): string {
  return game.userColor === "white" ? game.black : game.white
}

/** Real people we can name: excludes anonymous Lichess players and computer opponents. */
function isNamedOpponent(name: string): boolean {
  return name !== "Anonymous" && !name.startsWith("Stockfish level")
}

/** Moves the player themself made (white makes the odd plies). */
function userMoves(game: ChessGame): number {
  if (!game.plies) return 0
  return game.userColor === "white" ? Math.ceil(game.plies / 2) : Math.floor(game.plies / 2)
}

function wdl(games: ChessGame[]) {
  let wins = 0
  let losses = 0
  let draws = 0
  for (const g of games) {
    if (g.result === "win") wins++
    else if (g.result === "loss") losses++
    else draws++
  }
  return { games: games.length, wins, losses, draws }
}

// ---------- ratings (always per time control) ----------

/**
 * The one rating pool per time control whose numbers we report. Games in other
 * pools (Lichess ultraBullet/correspondence, any variant, Chess.com chess960)
 * still count in totals, but their ratings are a different scale.
 */
const POOL_TIME_CONTROL: Record<string, TimeControl> = {
  bullet: "bullet",
  blitz: "blitz",
  rapid: "rapid",
  classical: "classical",
  chess_bullet: "bullet",
  chess_blitz: "blitz",
  chess_rapid: "rapid",
  chess_daily: "classical",
}

/** Does this game's rating belong on the time control's rating line? */
export function inMainPool(g: ChessGame): boolean {
  if (!g.userRating || !isStandard(g)) return false
  if (g.ratingPool === undefined) return true // platform doesn't distinguish pools
  return POOL_TIME_CONTROL[g.ratingPool] === g.timeControl
}

export function calculateRatingByTimeControl(games: ChessGame[]): TimeControlRatingStats[] {
  const out: TimeControlRatingStats[] = []
  for (const timeControl of TIME_CONTROLS) {
    const tcGames = games.filter((g) => g.timeControl === timeControl && inMainPool(g))
    if (tcGames.length === 0) continue

    let peak = -Infinity
    let peakDate = ""
    let low = Infinity
    const consider = (rating: number | undefined, date: Date) => {
      if (!rating) return
      if (rating > peak) {
        peak = rating
        peakDate = localDateKey(date)
      }
      if (rating < low) low = rating
    }
    for (const g of tcGames) {
      consider(g.userRating, g.date)
      consider(g.ratingAfter, g.date)
    }

    // Per-game rating change, rated games only. Exact when the platform gives the
    // rating after the game (Lichess); otherwise the change to the next rated game
    // in the same time control.
    let biggestGain = 0
    let biggestLoss = 0
    const rated = tcGames.filter((g) => g.rated !== false)
    for (let i = 0; i < rated.length; i++) {
      const g = rated[i]
      let delta: number | undefined
      if (g.ratingAfter) delta = g.ratingAfter - g.userRating
      else if (i + 1 < rated.length) delta = rated[i + 1].userRating - g.userRating
      if (delta === undefined) continue
      if (delta > biggestGain) biggestGain = delta
      if (delta < biggestLoss) biggestLoss = delta
    }

    const last = tcGames[tcGames.length - 1]
    out.push({
      timeControl,
      games: tcGames.length,
      start: tcGames[0].userRating,
      end: last.ratingAfter ?? last.userRating,
      peak,
      peakDate,
      low,
      biggestGain,
      biggestLoss: Math.abs(biggestLoss),
    })
  }
  return out
}

/** The player's "main" time control: the one they played most. */
export function mainTimeControlOf(games: ChessGame[]): TimeControl | null {
  const counts = new Map<TimeControl, number>()
  for (const g of games) counts.set(g.timeControl, (counts.get(g.timeControl) ?? 0) + 1)
  let best: TimeControl | null = null
  for (const tc of TIME_CONTROLS) {
    if ((counts.get(tc) ?? 0) > (best ? counts.get(best)! : 0)) best = tc
  }
  return best
}

function calculateTimeControlStats(games: ChessGame[]): TimeControlStats[] {
  return TIME_CONTROLS.flatMap((timeControl) => {
    const tcGames = games.filter((g) => g.timeControl === timeControl)
    if (tcGames.length === 0) return []
    const record = wdl(tcGames)
    const ratings = tcGames.filter(inMainPool).map((g) => g.userRating)
    return [
      {
        timeControl,
        ...record,
        winRate: pct(record.wins, record.games),
        averageRating: ratings.length ? Math.round(ratings.reduce((a, b) => a + b, 0) / ratings.length) : 0,
        highestRating: ratings.length ? Math.max(...ratings) : undefined,
      },
    ]
  })
}

function calculateRatingTimeline(games: ChessGame[]): RatingProgression[] {
  // Highest rating per day per time control, in date order.
  const byKey = new Map<string, RatingProgression>()
  for (const g of games) {
    if (!inMainPool(g)) continue
    const key = `${localDateKey(g.date)}-${g.timeControl}`
    const existing = byKey.get(key)
    if (!existing || existing.rating < g.userRating) {
      byKey.set(key, { date: g.date, rating: g.userRating, timeControl: g.timeControl })
    }
  }
  return [...byKey.values()].sort((a, b) => a.date.getTime() - b.date.getTime())
}

// ---------- player ----------

function calculatePlayerStats(
  games: ChessGame[],
  ctx: BuildContext,
  main: TimeControlRatingStats | undefined,
): PlayerStats {
  const record = ctx.totals ?? wdl(games)
  const totalGames = ctx.totals?.games ?? games.length

  let currentWinStreak = 0
  let longestWinStreak = 0
  let currentLoseStreak = 0
  let longestLosingStreak = 0
  for (const g of games) {
    if (g.result === "win") {
      currentWinStreak++
      currentLoseStreak = 0
    } else if (g.result === "loss") {
      currentLoseStreak++
      currentWinStreak = 0
    } else {
      currentWinStreak = 0
      currentLoseStreak = 0
    }
    longestWinStreak = Math.max(longestWinStreak, currentWinStreak)
    longestLosingStreak = Math.max(longestLosingStreak, currentLoseStreak)
  }

  const dayKeys = [...new Set(games.map((g) => localDateKey(g.date)))].sort()
  let longestStreakDays = dayKeys.length > 0 ? 1 : 0
  let run = 1
  for (let i = 1; i < dayKeys.length; i++) {
    run = dayNumber(dayKeys[i]) - dayNumber(dayKeys[i - 1]) === 1 ? run + 1 : 1
    longestStreakDays = Math.max(longestStreakDays, run)
  }

  const ratedOpponents = games.filter((g) => g.opponentRating > 0)
  const wins = ratedOpponents.filter((g) => g.result === "win")
  const losses = ratedOpponents.filter((g) => g.result === "loss")
  const bestWin = wins.reduce<ChessGame | undefined>((b, g) => (!b || g.opponentRating > b.opponentRating ? g : b), undefined)
  const worstLoss = losses.reduce<ChessGame | undefined>((b, g) => (!b || g.opponentRating < b.opponentRating ? g : b), undefined)

  const withPlies = games.filter((g) => g.plies && g.plies > 0)
  const winsWithPlies = withPlies.filter((g) => g.result === "win")
  const fastestWin = winsWithPlies.reduce<ChessGame | undefined>((b, g) => (!b || g.plies! < b.plies! ? g : b), undefined)
  const longestGame = withPlies.reduce<ChessGame | undefined>((b, g) => (!b || g.plies! > b.plies! ? g : b), undefined)
  const shortestGame = withPlies.reduce<ChessGame | undefined>((b, g) => (!b || g.plies! < b.plies! ? g : b), undefined)

  const opponentRecords = new Map<string, { games: number; wins: number; losses: number; draws: number }>()
  for (const g of games) {
    const name = opponentOf(g)
    if (!isNamedOpponent(name)) continue
    const r = opponentRecords.get(name) ?? { games: 0, wins: 0, losses: 0, draws: 0 }
    r.games++
    if (g.result === "win") r.wins++
    else if (g.result === "loss") r.losses++
    else r.draws++
    opponentRecords.set(name, r)
  }
  const mostPlayed = [...opponentRecords.entries()].sort((a, b) => b[1].games - a[1].games)[0]

  const monthCounts = new Map<string, number>()
  for (const g of games) {
    const m = g.date.toLocaleString("en-US", { month: "long" })
    monthCounts.set(m, (monthCounts.get(m) ?? 0) + 1)
  }
  const mostActiveMonth = [...monthCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]

  let accountAge: string | undefined
  if (ctx.profile?.joined) {
    const now = ctx.now ?? new Date()
    const totalMonths =
      (now.getFullYear() - ctx.profile.joined.getFullYear()) * 12 + (now.getMonth() - ctx.profile.joined.getMonth())
    const years = Math.floor(totalMonths / 12)
    const months = Math.max(0, totalMonths % 12)
    accountAge = years > 0 ? `${years}y ${months}m` : `${months}m`
  }

  const movesOf = (g: ChessGame) => Math.ceil(g.plies! / 2)
  const currentRating = ctx.totals?.rating ?? main?.end ?? 0
  const bestRating = ctx.totals ? Math.max(ctx.totals.rating, main?.peak ?? 0) : main?.peak ?? 0

  return {
    username: ctx.username,
    platform: ctx.platform,
    totalGames,
    wins: record.wins,
    losses: record.losses,
    draws: record.draws,
    winRate: pct(record.wins, totalGames),
    bestRating: Number.isFinite(bestRating) ? bestRating : 0,
    currentRating,
    longestWinStreak,
    longestLosingStreak,
    biggestRatingGain: main?.biggestGain ?? 0,
    accountAge,
    country: ctx.profile?.country,
    title: ctx.profile?.title,
    passport: ctx.profile?.extras,
    activeDays: dayKeys.length,
    mostActiveMonth,
    longestStreakDays,
    firstGameDate: games[0]?.date,
    lastGameDate: games[games.length - 1]?.date,
    bestWin: bestWin ? { opponent: opponentOf(bestWin), rating: bestWin.opponentRating, date: bestWin.date } : undefined,
    worstLoss: worstLoss
      ? { opponent: opponentOf(worstLoss), rating: worstLoss.opponentRating, date: worstLoss.date }
      : undefined,
    fastestWin: fastestWin ? { moves: movesOf(fastestWin), time: localDateKey(fastestWin.date) } : undefined,
    longestGame: longestGame
      ? {
          moves: movesOf(longestGame),
          duration: longestGame.durationSec
            ? `${Math.round(longestGame.durationSec / 60)} min`
            : `${movesOf(longestGame)} moves`,
        }
      : undefined,
    shortestGame: shortestGame ? { moves: movesOf(shortestGame) } : undefined,
    uniqueOpponents: opponentRecords.size,
    mostPlayedOpponent: mostPlayed ? { name: mostPlayed[0], ...mostPlayed[1] } : undefined,
  }
}

// ---------- openings ----------

function openingStatsBy(games: ChessGame[], keyOf: (g: ChessGame) => string, limit: number): OpeningStats[] {
  const stats = new Map<string, OpeningStats>()
  for (const g of games) {
    const name = keyOf(g)
    let s = stats.get(name)
    if (!s) {
      s = { name, games: 0, wins: 0, losses: 0, draws: 0, winRate: 0, ecoCode: g.ecoCode, asWhite: 0, asBlack: 0 }
      s.isGambit = gambitKind(name) !== null
      stats.set(name, s)
    }
    s.games++
    if (g.result === "win") s.wins++
    else if (g.result === "loss") s.losses++
    else s.draws++
    if (g.userColor === "white") s.asWhite!++
    else s.asBlack!++
  }
  return [...stats.values()]
    .map((s) => ({ ...s, winRate: pct(s.wins, s.games) }))
    .sort((a, b) => b.games - a.games)
    .slice(0, limit)
}

function gamesWithOpenings(games: ChessGame[]): ChessGame[] {
  return games.filter((g) => isStandard(g) && isKnownOpening(g.opening))
}

function calculateGambitStats(games: ChessGame[]): GambitStats {
  const s: GambitStats = { games: 0, accepted: 0, declined: 0, wins: 0, winRate: 0 }
  for (const g of gamesWithOpenings(games)) {
    const kind = gambitKind(g.opening)
    if (!kind) continue
    s.games++
    if (kind === "accepted") s.accepted++
    if (kind === "declined") s.declined++
    if (g.result === "win") s.wins++
  }
  s.winRate = pct(s.wins, s.games)
  return s
}

function mostCommonLine(games: ChessGame[], lines: Map<string, string[]>): string | undefined {
  const counts = new Map<string, { count: number; sans: string[] }>()
  for (const g of games) {
    const sans = lines.get(g.id)
    if (!sans || sans.length === 0) continue
    const key = sans.join(" ")
    const c = counts.get(key) ?? { count: 0, sans }
    c.count++
    counts.set(key, c)
  }
  const best = [...counts.values()].sort((a, b) => b.count - a.count)[0]
  return best ? formatLine(best.sans) : undefined
}

const KNOWN_FIRST_MOVES = ["e4", "d4", "Nf3", "c4", "g3", "b3"]

function calculateFirstMoveStats(games: ChessGame[], firstMoves: Map<string, string>): FirstMoveStat[] {
  const counts = new Map<string, { games: number; wins: number }>()
  for (const g of games) {
    if (g.userColor !== "white") continue
    const san = firstMoves.get(g.id)
    if (!san) continue
    const label = KNOWN_FIRST_MOVES.includes(san) ? san : "Other"
    const r = counts.get(label) ?? { games: 0, wins: 0 }
    r.games++
    if (g.result === "win") r.wins++
    counts.set(label, r)
  }
  return [...counts.entries()]
    .map(([move, r]) => ({ move, games: r.games, winRate: pct(r.wins, r.games) }))
    .sort((a, b) => b.games - a.games)
}

// ---------- colours, activity, habits ----------

function calculateColorStats(games: ChessGame[]): ColorStats[] {
  return (["white", "black"] as const).map((color) => {
    const r = wdl(games.filter((g) => g.userColor === color))
    return { color, ...r, winRate: pct(r.wins, r.games) }
  })
}

function calculateMonthlyActivity(games: ChessGame[]): MonthlyActivity[] {
  // Games are sorted ascending, so insertion order is chronological.
  const months = new Map<string, MonthlyActivity>()
  for (const g of games) {
    const key = `${g.date.getFullYear()}-${g.date.getMonth()}`
    const m = months.get(key) ?? {
      month: g.date.toLocaleDateString("en-US", { month: "short" }),
      games: 0,
      wins: 0,
      losses: 0,
      draws: 0,
    }
    m.games++
    if (g.result === "win") m.wins++
    else if (g.result === "loss") m.losses++
    else m.draws++
    months.set(key, m)
  }
  return [...months.values()]
}

function calculateDailyActivity(games: ChessGame[]): DailyActivity[] {
  const days = new Map<string, DailyActivity>()
  for (const g of games) {
    const date = localDateKey(g.date)
    const d = days.get(date) ?? { date, games: 0, wins: 0, losses: 0, draws: 0 }
    d.games++
    if (g.result === "win") d.wins++
    else if (g.result === "loss") d.losses++
    else d.draws++
    days.set(date, d)
  }
  return [...days.values()]
}

function calculatePlayHabits(games: ChessGame[]): PlayHabits {
  const hourCounts = new Array(24).fill(0)
  const dayCounts = new Array(7).fill(0)
  for (const g of games) {
    hourCounts[g.date.getHours()]++
    dayCounts[g.date.getDay()]++
  }
  const mostActiveHour = hourCounts.indexOf(Math.max(...hourCounts))
  const mostActiveDayIndex = dayCounts.indexOf(Math.max(...dayCounts))
  const nightGames = hourCounts.reduce((sum, n, h) => (h >= 20 || h < 6 ? sum + n : sum), 0)
  const weekendGames = dayCounts[0] + dayCounts[6]

  return {
    mostActiveDay: DAY_NAMES[mostActiveDayIndex],
    mostActiveHour,
    nightGames,
    dayGames: games.length - nightGames,
    weekendGames,
    weekdayGames: games.length - weekendGames,
    hourlyDistribution: hourCounts.flatMap((n, hour) => (n > 0 ? [{ hour, games: n }] : [])),
    dayOfWeekDistribution: dayCounts.flatMap((n, i) => (n > 0 ? [{ day: DAY_NAMES[i], games: n }] : [])),
  }
}

function calculateActivityStats(games: ChessGame[]): ActivityStats {
  const dayCount = new Map<string, { date: Date; games: number }>()
  for (const g of games) {
    const key = localDateKey(g.date)
    const d = dayCount.get(key) ?? { date: g.date, games: 0 }
    d.games++
    dayCount.set(key, d)
  }
  let mostActiveDay: ActivityStats["mostActiveDay"] = null
  for (const d of dayCount.values()) {
    if (!mostActiveDay || d.games > mostActiveDay.games) mostActiveDay = { date: d.date.toDateString(), games: d.games }
  }

  const monthCount = new Map<string, number>()
  for (const g of games) {
    const month = g.date.toLocaleDateString("en-US", { month: "long", year: "numeric" })
    monthCount.set(month, (monthCount.get(month) ?? 0) + 1)
  }
  let quietestMonth: string | null = null
  let quietestMonthGames = Infinity
  for (const [month, count] of monthCount) {
    if (count < quietestMonthGames) {
      quietestMonthGames = count
      quietestMonth = month
    }
  }

  const weekRecords = new Map<string, { games: number; wins: number }>()
  for (const g of games) {
    const weekStart = new Date(g.date.getFullYear(), g.date.getMonth(), g.date.getDate() - g.date.getDay())
    const key = localDateKey(weekStart)
    const r = weekRecords.get(key) ?? { games: 0, wins: 0 }
    r.games++
    if (g.result === "win") r.wins++
    weekRecords.set(key, r)
  }
  let bestWeek: ActivityStats["bestWeek"] = null
  let worstWeek: ActivityStats["worstWeek"] = null
  for (const [weekStart, r] of weekRecords) {
    if (r.games < 3) continue
    const winRate = (r.wins / r.games) * 100
    if (!bestWeek || winRate > bestWeek.winRate) bestWeek = { weekStart, winRate, games: r.games }
    if (!worstWeek || winRate < worstWeek.winRate) worstWeek = { weekStart, winRate, games: r.games }
  }

  const rated = games.filter((g) => g.rated !== false).length
  return {
    mostActiveDay,
    quietestMonth,
    quietestMonthGames: quietestMonth ? quietestMonthGames : 0,
    milestoneGames: MILESTONE_THRESHOLDS.filter((n) => n <= games.length).map((milestone) => ({
      milestone,
      date: games[milestone - 1].date,
    })),
    totalMovesPlayed: games.reduce((sum, g) => sum + userMoves(g), 0),
    ratedGames: rated,
    casualGames: games.length - rated,
    bestWeek,
    worstWeek,
  }
}

function calculateEndings(games: ChessGame[]): EndingsBreakdown {
  const endings: EndingsBreakdown = { wins: {}, losses: {}, draws: {} }
  for (const g of games) {
    const method = g.endMethod ?? "other"
    const bucket = g.result === "win" ? endings.wins : g.result === "loss" ? endings.losses : endings.draws
    bucket[method] = (bucket[method] ?? 0) + 1
  }
  return endings
}

// ---------- opponents ----------

function calculateTopOpponents(games: ChessGame[]): NonNullable<ChessWrapData["topOpponents"]> {
  const records = new Map<string, { name: string; games: number; wins: number; losses: number; draws: number }>()
  for (const g of games) {
    const name = opponentOf(g)
    if (!isNamedOpponent(name)) continue
    const r = records.get(name) ?? { name, games: 0, wins: 0, losses: 0, draws: 0 }
    r.games++
    if (g.result === "win") r.wins++
    else if (g.result === "loss") r.losses++
    else r.draws++
    records.set(name, r)
  }
  return [...records.values()].sort((a, b) => b.games - a.games).slice(0, 5)
}

function calculateRivalryStats(games: ChessGame[]): RivalryStats {
  const lastResult = new Map<string, ChessGame["result"]>()
  let revengeWins = 0
  const records = new Map<string, { games: number; wins: number; losses: number; draws: number }>()

  for (const g of games) {
    const name = opponentOf(g)
    if (!isNamedOpponent(name)) continue
    if (lastResult.get(name) === "loss" && g.result === "win") revengeWins++
    lastResult.set(name, g.result)
    const r = records.get(name) ?? { games: 0, wins: 0, losses: 0, draws: 0 }
    r.games++
    if (g.result === "win") r.wins++
    else if (g.result === "loss") r.losses++
    else r.draws++
    records.set(name, r)
  }

  let rival: RivalryStats["rival"] = null
  let nemesis: RivalryStats["nemesis"] = null
  let favoriteVictim: RivalryStats["favoriteVictim"] = null
  let nemesisScore = Infinity
  let victimScore = -Infinity
  for (const [name, r] of records) {
    if (!rival || r.games > rival.games) rival = { name, ...r }
    if (r.games < NEMESIS_MIN_GAMES) continue
    const score = (r.wins + r.draws / 2) / r.games
    if (score < nemesisScore || (score === nemesisScore && nemesis && r.games > nemesis.games)) {
      nemesisScore = score
      nemesis = { name, ...r }
    }
    if (score > victimScore || (score === victimScore && favoriteVictim && r.games > favoriteVictim.games)) {
      victimScore = score
      favoriteVictim = { name, ...r }
    }
  }
  // A "nemesis" you beat most of the time isn't one.
  if (nemesis && nemesisScore >= 0.5) nemesis = null
  if (favoriteVictim && victimScore <= 0.5) favoriteVictim = null

  let highestRatedOpponentFaced: RivalryStats["highestRatedOpponentFaced"] = null
  let highestRatedOpponentBeaten: RivalryStats["highestRatedOpponentBeaten"] = null
  let biggestUpsetWin: RivalryStats["biggestUpsetWin"] = null
  let biggestUpsetLoss: RivalryStats["biggestUpsetLoss"] = null
  for (const g of games) {
    if (!g.opponentRating) continue
    const name = opponentOf(g)
    if (!highestRatedOpponentFaced || g.opponentRating > highestRatedOpponentFaced.rating) {
      highestRatedOpponentFaced = { name, rating: g.opponentRating }
    }
    if (!g.userRating) continue
    if (g.result === "win") {
      if (!highestRatedOpponentBeaten || g.opponentRating > highestRatedOpponentBeaten.rating) {
        highestRatedOpponentBeaten = { name, rating: g.opponentRating }
      }
      const gap = g.opponentRating - g.userRating
      if (gap > 0 && (!biggestUpsetWin || gap > biggestUpsetWin.ratingGap)) {
        biggestUpsetWin = { opponent: name, ratingGap: gap, opponentRating: g.opponentRating }
      }
    } else if (g.result === "loss") {
      const gap = g.userRating - g.opponentRating
      if (gap > 0 && (!biggestUpsetLoss || gap > biggestUpsetLoss.ratingGap)) {
        biggestUpsetLoss = { opponent: name, ratingGap: gap, opponentRating: g.opponentRating }
      }
    }
  }
  // Wins against opponents with no rating (e.g. Hamduk sample games) still count as "beaten".
  if (!highestRatedOpponentBeaten) {
    const w = games.filter((g) => g.result === "win" && g.opponentRating > 0)
    const best = w.sort((a, b) => b.opponentRating - a.opponentRating)[0]
    if (best) highestRatedOpponentBeaten = { name: opponentOf(best), rating: best.opponentRating }
  }

  return {
    nemesis,
    favoriteVictim,
    rival,
    highestRatedOpponentFaced,
    highestRatedOpponentBeaten,
    biggestUpsetWin,
    biggestUpsetLoss,
    revengeWins,
  }
}

// ---------- playstyle (rule-based, from real moves) ----------

function calculatePlaystyle(games: ChessGame[], tactical: TacticalStats, gamesParsed: number, gambits: GambitStats): PlaystyleAnalysis {
  const withPlies = games.filter((g) => g.plies && g.plies > 0)
  const averageGameLength = withPlies.length
    ? Math.round(withPlies.reduce((s, g) => s + Math.ceil(g.plies! / 2), 0) / withPlies.length)
    : 0

  // Aggression = how often you check, how often decisive games end quickly, how often you gambit.
  // Each trait is scaled to 0..1 against a "very aggressive" reference value.
  let aggressiveScore = 50
  if (gamesParsed > 0) {
    const checksPerGame = tactical.totalChecksDelivered / gamesParsed
    const shortDecisive = withPlies.filter((g) => g.result !== "draw" && g.plies! <= 60).length / Math.max(1, withPlies.length)
    const gambitShare = gambits.games / gamesParsed
    aggressiveScore = Math.round(
      100 * (0.45 * Math.min(1, checksPerGame / 6) + 0.35 * Math.min(1, shortDecisive / 0.5) + 0.2 * Math.min(1, gambitShare / 0.3)),
    )
  }

  let comebackChances = 0
  let comebacks = 0
  let clutchWins = 0
  let maxLossStreak = 0
  let lossStreak = 0
  let lossStreaks = 0
  for (let i = 0; i < games.length; i++) {
    const g = games[i]
    if (i > 0 && games[i - 1].result === "loss") {
      comebackChances++
      if (g.result === "win") comebacks++
    }
    if (g.result === "win" && g.userRating > 0 && g.opponentRating > g.userRating) clutchWins++
    if (g.result === "loss") {
      lossStreak++
      maxLossStreak = Math.max(maxLossStreak, lossStreak)
    } else {
      if (lossStreak > 0) lossStreaks++
      lossStreak = 0
    }
  }
  const tilt = games.length
    ? Math.min(100, (maxLossStreak / 10) * 50 + (lossStreaks / Math.max(1, games.length / 10)) * 50)
    : 0

  const real = games.filter((g) => typeof g.accuracy === "number")
  const realAccuracyAverage = real.length ? round1(real.reduce((s, g) => s + g.accuracy!, 0) / real.length) : null

  return {
    aggressiveScore,
    positionalScore: 100 - aggressiveScore,
    averageGameLength,
    riskLevel: aggressiveScore > 60 ? "High" : aggressiveScore > 40 ? "Medium" : "Low",
    comebackRate: pct(comebacks, comebackChances),
    clutchWins,
    tiltTendency: round1(tilt),
    // Platform-computed accuracy only. Stockfish estimates are patched in later.
    averageAccuracy: realAccuracyAverage ?? 0,
    averageACPL: 0,
    totalBlunders: 0,
    totalMistakes: 0,
    totalInaccuracies: 0,
    gamesAnalyzed: real.length,
    realAccuracyGames: real.length,
    realAccuracyAverage,
  }
}

// ---------- coach notes (rule-based) ----------

function generateCoachNotes(
  player: PlayerStats,
  openings: OpeningStats[],
  narrationMode: "coach" | "roast" | "neutral",
): AIInsights {
  const { winRate, totalGames } = player
  const topOpening = openings[0]?.name

  let persona = "The Balanced Player"
  if (winRate > 60 && totalGames > 50) persona = "The Grandmaster in Training"
  else if (winRate < 45 && player.longestWinStreak > 7) persona = "The Streak Chaser"
  else if ((player.activeDays ?? 0) > 200) persona = "The Iron Grinder"
  else if (winRate < 40) persona = "The Eternal Student"
  else if (player.biggestRatingGain > 30) persona = "The Rapid Climber"

  const strengths: string[] = []
  const weaknesses: string[] = []
  if (winRate > 52) strengths.push("Match consistency")
  if (player.longestWinStreak >= 5) strengths.push("High momentum control")
  if (player.bestRating > player.currentRating + 100) weaknesses.push("Peak maintenance")
  if (openings[0] && openings[0].games >= 5 && openings[0].winRate > 60) strengths.push(`${openings[0].name} specialist`)

  const improvementTips: string[] = []
  if (winRate < 50) improvementTips.push("Focus on tactical precision in even endgames")
  if (totalGames < 100) improvementTips.push("Play more games to steady your rating")
  if (weaknesses.length > 0) improvementTips.push(`Work on your ${weaknesses[0].toLowerCase()}`)

  const coachMode =
    narrationMode === "roast"
      ? undefined
      : `You've shown real dedication as "${persona}". ${player.activeDays} active days says it all.${
          topOpening ? ` Your ${topOpening} is a weapon;` : ""
        } let's tighten up your ${weaknesses[0]?.toLowerCase() || "middlegame"} to keep that rating climbing.`
  // Roast the chess, never the person.
  const roastMode =
    narrationMode === "roast"
      ? `"${persona}"? ${totalGames} games and your pieces still look surprised every time the clock starts. That ${player.longestWinStreak}-game win streak was lovely while it lasted.`
      : undefined

  return {
    persona,
    moodOfYear: (player.activeDays ?? 0) > 100 ? "Determined" : "Casual",
    strengths: strengths.length ? strengths : ["Undaunted"],
    weaknesses: weaknesses.length ? weaknesses : ["Overconfidence"],
    improvementTips,
    narration: `A year of ${totalGames.toLocaleString()} battles on the board!`,
    coachMode,
    roastMode,
  }
}

// ---------- highlights & badges ----------

function highlightGame(g: ChessGame): HighlightGame["game"] {
  // Drop the PGN text from saved highlights: it can be large and the link is what matters.
  return { ...g, pgn: "", moves: "", gameUrl: g.gameUrl }
}

function generateHighlights(games: ChessGame[]): HighlightGame[] {
  const highlights: HighlightGame[] = []
  const wins = games.filter((g) => g.result === "win")

  const bestWin = wins.filter((g) => g.opponentRating > 0).sort((a, b) => b.opponentRating - a.opponentRating)[0]
  if (bestWin) {
    highlights.push({
      type: "best",
      game: highlightGame(bestWin),
      reason: `You beat an opponent rated ${bestWin.opponentRating}.`,
    })
  }

  const longest = games.filter((g) => g.plies).sort((a, b) => b.plies! - a.plies!)[0]
  if (longest) {
    highlights.push({
      type: "longest",
      game: highlightGame(longest),
      reason: `Your longest battle: ${Math.ceil(longest.plies! / 2)} moves.`,
    })
  }

  const fastest = wins.filter((g) => g.plies).sort((a, b) => a.plies! - b.plies!)[0]
  if (fastest) {
    highlights.push({
      type: "fastest",
      game: highlightGame(fastest),
      reason: `Your quickest win: ${Math.ceil(fastest.plies! / 2)} moves.`,
    })
  }

  return highlights
}

function generateAchievements(games: ChessGame[], player: PlayerStats, main: TimeControl | null): Achievement[] {
  const achievements: Achievement[] = []
  const mainGames = games.filter((g) => g.timeControl === main && inMainPool(g))

  const firstAt = (rating: number) => mainGames.find((g) => (g.ratingAfter ?? g.userRating) >= rating)?.date
  for (const [rating, title] of [
    [2000, "2000+ Club"],
    [1500, "Intermediate Master"],
  ] as const) {
    const at = firstAt(rating)
    if (at) achievements.push({ type: "rating", title, description: `Reached ${rating}+ rating`, earnedAt: at })
  }

  // Date the streak first reached N.
  const streakReachedAt = (n: number) => {
    let s = 0
    for (const g of games) {
      s = g.result === "win" ? s + 1 : 0
      if (s === n) return g.date
    }
    return undefined
  }
  const s10 = streakReachedAt(10)
  if (s10) achievements.push({ type: "streak", title: "Unstoppable Force", description: `${player.longestWinStreak}-game win streak`, earnedAt: s10 })
  const s5 = streakReachedAt(5)
  if (s5) achievements.push({ type: "streak", title: "On Fire", description: "5+ game win streak", earnedAt: s5 })

  if (games.length >= 1000) {
    achievements.push({ type: "rating", title: "Chess Addict", description: "Played 1,000+ games", earnedAt: games[999].date })
  } else if (games.length >= 500) {
    achievements.push({ type: "rating", title: "Dedicated Player", description: "Played 500+ games", earnedAt: games[499].date })
  }
  return achievements
}

function generateTrainingPlan(openings: OpeningStats[]): TrainingPlan[] {
  return [
    {
      week: 1,
      focus: "Opening Preparation",
      drills: ["Study your top 3 openings", "Learn one new opening line"],
      openingSuggestions: openings.slice(0, 3).map((o) => o.name),
      endgameTopics: [],
    },
    {
      week: 2,
      focus: "Tactical Training",
      drills: ["Solve 20 tactics puzzles daily", "Review tactical motifs"],
      openingSuggestions: [],
      endgameTopics: [],
    },
    {
      week: 3,
      focus: "Endgame Mastery",
      drills: ["Practice rook endgames", "Study pawn endgames"],
      openingSuggestions: [],
      endgameTopics: ["Rook endgames", "Pawn endgames", "Opposition"],
    },
    {
      week: 4,
      focus: "Game Review",
      drills: ["Analyze your losses", "Find missed tactics"],
      openingSuggestions: [],
      endgameTopics: [],
    },
  ]
}

// ---------- entry point ----------

export function buildWrapData(
  inputGames: ChessGame[],
  ctx: BuildContext,
  onProgress?: (done: number, total: number) => void,
): ChessWrapData {
  // Defensive: callers already sort, but every stat below depends on date order.
  const sorted = [...inputGames].sort((a, b) => a.date.getTime() - b.date.getTime())
  const pass = runPgnPass(sorted, onProgress)
  const games = pass.games

  const ratingByTimeControl = calculateRatingByTimeControl(games)
  const mainTimeControl = mainTimeControlOf(games)
  const mainRating = ratingByTimeControl.find((r) => r.timeControl === mainTimeControl)
  const player = calculatePlayerStats(games, ctx, mainRating)

  const openingGames = gamesWithOpenings(games)
  const topOpenings = openingStatsBy(openingGames, (g) => g.opening, 10)
  const openingFamilies = openingStatsBy(openingGames, (g) => openingGroup(g.opening), 15)
  const topFamily = openingFamilies[0]
  const topOpeningLine = topFamily
    ? mostCommonLine(
        openingGames.filter((g) => openingGroup(g.opening) === topFamily.name),
        pass.openingLines,
      )
    : undefined
  const gambitStats = calculateGambitStats(games)
  const openingsByColor = {
    white: openingStatsBy(openingGames.filter((g) => g.userColor === "white"), (g) => openingGroup(g.opening), 10),
    black: openingStatsBy(openingGames.filter((g) => g.userColor === "black"), (g) => openingGroup(g.opening), 10),
  }

  const timeOnBoard = games.reduce(
    (acc, g) => (g.durationSec ? { totalSec: acc.totalSec + g.durationSec, measuredGames: acc.measuredGames + 1 } : acc),
    { totalSec: 0, measuredGames: 0 },
  )

  return {
    schemaVersion: 2,
    year: ctx.year,
    generatedAt: (ctx.now ?? new Date()).toISOString(),
    player,
    timeControlBreakdown: calculateTimeControlStats(games),
    colorStats: calculateColorStats(games),
    monthlyActivity: calculateMonthlyActivity(games),
    ratingProgression: calculateRatingTimeline(games),
    topOpenings,
    playstyle: calculatePlaystyle(games, pass.tactical, pass.gamesParsed, gambitStats),
    aiInsights: generateCoachNotes(player, topOpenings, ctx.narrationMode ?? "coach"),
    highlights: generateHighlights(games),
    trainingPlan: generateTrainingPlan(topOpenings),
    playHabits: calculatePlayHabits(games),
    achievements: generateAchievements(games, player, mainTimeControl),
    tacticalStats: pass.tactical,
    activityStats: calculateActivityStats(games),
    rivalryStats: calculateRivalryStats(games),
    firstMoveStats: calculateFirstMoveStats(games, pass.firstMoves),
    dateRange: {
      start: games[0]?.date ?? new Date(ctx.year, 0, 1),
      end: games[games.length - 1]?.date ?? new Date(ctx.year, 0, 1),
    },
    dailyActivity: calculateDailyActivity(games),
    endings: calculateEndings(games),
    timeOnBoard,
    mainTimeControl,
    ratingByTimeControl,
    openingFamilies,
    topOpeningLine,
    gambitStats,
    totalPlies: games.reduce((s, g) => s + (g.plies ?? 0), 0),
    coverage: ctx.coverage,
    hamduk: ctx.hamduk,
    topOpponents: calculateTopOpponents(games),
    openingsByColor,
    ecoSpread: calculateEcoSpread(openingGames),
    timeControlDetails: calculateTimeControlDetails(games),
    quiz: pass.quiz,
  }
}

export function calculateEcoSpread(games: ChessGame[]): Record<"A" | "B" | "C" | "D" | "E", number> {
  const spread = { A: 0, B: 0, C: 0, D: 0, E: 0 }
  for (const g of games) {
    const v = g.ecoCode?.[0]?.toUpperCase()
    if (v === "A" || v === "B" || v === "C" || v === "D" || v === "E") spread[v]++
  }
  return spread
}

export function calculateTimeControlDetails(games: ChessGame[]): TimeControlDetail[] {
  const by = new Map<TimeControl, { plies: number; lengthGames: number; totalSec: number; measuredGames: number }>()
  for (const g of games) {
    const d = by.get(g.timeControl) ?? { plies: 0, lengthGames: 0, totalSec: 0, measuredGames: 0 }
    if (g.plies) {
      d.plies += g.plies
      d.lengthGames++
    }
    if (g.durationSec) {
      d.totalSec += g.durationSec
      d.measuredGames++
    }
    by.set(g.timeControl, d)
  }
  return [...by.entries()].map(([timeControl, d]) => ({
    timeControl,
    avgMoves: d.lengthGames ? Math.round(d.plies / d.lengthGames / 2) : null,
    totalSec: d.totalSec,
    measuredGames: d.measuredGames,
  }))
}
