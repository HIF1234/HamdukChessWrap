export type Platform = "chess.com" | "lichess" | "hamduk"

export type TimeControl = "bullet" | "blitz" | "rapid" | "classical"

export type GameResult = "win" | "loss" | "draw"

export type EndMethod =
  | "checkmate"
  | "resignation"
  | "timeout"
  | "abandoned"
  | "stalemate"
  | "repetition"
  | "agreement"
  | "insufficient"
  | "fifty-move"
  | "timeout-vs-insufficient"
  | "other"

export interface ChessGame {
  id: string
  date: Date
  white: string
  black: string
  result: GameResult
  timeControl: TimeControl
  whiteRating: number
  blackRating: number
  moves: string
  opening: string
  termination: string
  pgn: string
  userColor: "white" | "black"
  userRating: number
  opponentRating: number
  accuracy?: number // Added accuracy field for game quality
  moveCount?: number // Added move count for game length analysis
  ecoCode?: string // Added ECO code for opening classification
  rated?: boolean // Real "rated" flag from Chess.com/Lichess API
  // ---- schema v2 ----
  plies?: number // half-moves, from chess.js (or the platform's own ply count); never from regex
  durationSec?: number // real wall-clock duration when the platform gives start + end times
  endMethod?: EndMethod
  gameUrl?: string // link to the game on its own platform
  variant?: string // "standard" | "chess960" | "threeCheck" | ...
  ratingAfter?: number // user's rating after the game, when the platform provides it
  openingName?: string // platform-provided opening name (Lichess), preferred over the ECO table
  // The platform's rating pool, e.g. Lichess "blitz" / "ultraBullet" / "correspondence" / "threeCheck",
  // Chess.com "chess_blitz" / "chess960_daily". Ratings are only comparable within one pool.
  ratingPool?: string
}

export interface PlayerStats {
  username: string
  platform: Platform
  totalGames: number
  wins: number
  losses: number
  draws: number
  winRate: number
  bestRating: number
  currentRating: number
  longestWinStreak: number
  biggestRatingGain: number
  accountAge?: string
  country?: string
  title?: string
  /** Profile extras for the chess passport card */
  passport?: PassportExtras
  activeDays?: number
  mostActiveMonth?: string
  longestStreakDays?: number
  firstGameDate?: Date
  lastGameDate?: Date
  bestWin?: { opponent: string; rating: number; date: Date }
  worstLoss?: { opponent: string; rating: number; date: Date }
  longestLosingStreak?: number
  // Added comprehensive stats from requirements
  fastestWin?: { moves: number; time: string }
  longestGame?: { moves: number; duration: string }
  shortestGame?: { moves: number }
  uniqueOpponents?: number
  mostPlayedOpponent?: { name: string; games: number; wins: number; losses: number; draws: number }
}

export interface TimeControlStats {
  timeControl: TimeControl
  games: number
  wins: number
  losses: number
  draws: number
  winRate: number
  averageRating: number
  highestRating?: number // Added highest rating per time control
}

export interface OpeningStats {
  name: string
  games: number
  wins: number
  losses: number
  draws: number
  winRate: number
  ecoCode?: string // Added ECO code
  asWhite?: number // Games played as white with this opening
  asBlack?: number // Games played as black with this opening
  isGambit?: boolean // Whether this opening is classified as a gambit
}

// Real first-move breakdown as White, parsed directly from each game's PGN.
export interface FirstMoveStat {
  move: string
  games: number
  winRate: number
}

export interface ColorStats {
  color: "white" | "black"
  games: number
  wins: number
  losses: number
  draws: number
  winRate: number
  favoriteOpening?: string // Added favorite opening per color
}

export interface MonthlyActivity {
  month: string
  games: number
  wins: number
  losses: number
  draws: number
}

// Added new interface for time-based play habits
export interface PlayHabits {
  mostActiveDay: string
  mostActiveHour: number
  nightGames: number // 8PM - 6AM
  dayGames: number
  weekendGames: number
  weekdayGames: number
  hourlyDistribution: { hour: number; games: number }[]
  dayOfWeekDistribution: { day: string; games: number }[]
}

export interface RatingProgression {
  date: Date
  rating: number
  timeControl: TimeControl
}

export interface PlaystyleAnalysis {
  aggressiveScore: number
  positionalScore: number
  averageGameLength: number
  riskLevel: "Low" | "Medium" | "High"
  comebackRate: number
  clutchWins: number
  tiltTendency: number
  // Added game quality metrics (real Stockfish analysis over a sampled subset of games)
  averageAccuracy?: number
  averageACPL?: number
  totalBlunders?: number
  totalMistakes?: number
  totalInaccuracies?: number
  gamesAnalyzed?: number
  realAccuracyGames?: number // games with Chess.com's own computed accuracy, not estimated
  realAccuracyAverage?: number | null
}

export interface AIInsights {
  persona: string
  moodOfYear: string
  strengths: string[]
  weaknesses: string[]
  improvementTips: string[]
  narration: string
  coachMode?: string
  roastMode?: string
}

export interface HighlightGame {
  type: "best" | "worst" | "brilliant" | "fastest" | "longest" | "most_moves" | "most_time"
  game: ChessGame & { gameUrl?: string }
  reason: string
  keyPosition?: string
  criticalMove?: string
}

export interface TrainingPlan {
  week: number
  focus: string
  drills: string[]
  openingSuggestions: string[]
  endgameTopics: string[]
}

// Added new interface for achievements and milestones
export interface Achievement {
  type: "rating" | "streak" | "accuracy" | "opening" | "time_control"
  title: string
  description: string
  earnedAt: Date
  icon?: string
}

// Real activity stats counted directly from the fetched games (dates,
// rated flag, move counts already returned by the platform APIs).
export interface ActivityStats {
  mostActiveDay: { date: string; games: number } | null
  quietestMonth: string | null
  quietestMonthGames: number
  milestoneGames: { milestone: number; date: Date }[]
  totalMovesPlayed: number
  ratedGames: number
  casualGames: number
  bestWeek: { weekStart: string; winRate: number; games: number } | null
  worstWeek: { weekStart: string; winRate: number; games: number } | null
}

// Real opponent/rivalry stats, computed directly from fetched game results
// (no estimation).
export interface RivalryStats {
  nemesis: { name: string; games: number; wins: number; losses: number; draws: number } | null
  favoriteVictim: { name: string; games: number; wins: number; losses: number; draws: number } | null
  rival: { name: string; games: number; wins: number; losses: number; draws: number } | null
  highestRatedOpponentFaced: { name: string; rating: number } | null
  highestRatedOpponentBeaten: { name: string; rating: number } | null
  biggestUpsetWin: { opponent: string; ratingGap: number; opponentRating: number } | null
  biggestUpsetLoss: { opponent: string; ratingGap: number; opponentRating: number } | null
  revengeWins: number
}

// Real, zero-cost stats derived purely from legal-move search over each
// game's actual PGN (chess.js only — no engine, no paid API). See
// lib/pgn-analysis.ts.
export interface TacticalStats {
  totalPiecesCaptured: number
  totalChecksDelivered: number
  enPassantCaptures: number
  underpromotions: number
  fastestCheckmate: { moves: number; gameId: string } | null
  missedMateInOneByUser: number
  missedMateInOneByOpponent: number
  stalemateDraws: number
  threefoldDraws: number
  insufficientMaterialDraws: number
  fiftyMoveDraws: number
  shortDecisiveGames: number
  longestDrawStreak: number
  kingsideCastles: number
  queensideCastles: number
  uncastledGames: number
  avgCastlingMove: number | null
  avgIsolatedPawns: number | null
  avgDoubledPawns: number | null
  /** Missed mate-in-1 is only scanned in the most recent games (it is the slow part). */
  missedMateGamesChecked?: number
}

export interface ChessWrapDataV1Fields {
  player: PlayerStats
  timeControlBreakdown: TimeControlStats[]
  colorStats: ColorStats[]
  monthlyActivity: MonthlyActivity[]
  ratingProgression: RatingProgression[]
  topOpenings: OpeningStats[]
  playstyle: PlaystyleAnalysis
  aiInsights: AIInsights
  highlights: HighlightGame[]
  trainingPlan: TrainingPlan[]
  playHabits: PlayHabits // Added play habits
  achievements: Achievement[] // Added achievements
  tacticalStats: TacticalStats
  activityStats: ActivityStats
  rivalryStats: RivalryStats
  firstMoveStats: FirstMoveStat[]
  dateRange: {
    start: Date
    end: Date
  }
}

export interface ChessWrapDataV2Fields {
  dailyActivity: DailyActivity[]
  endings: EndingsBreakdown
  timeOnBoard: { totalSec: number; measuredGames: number }
  mainTimeControl: TimeControl | null
  ratingByTimeControl: TimeControlRatingStats[]
  openingFamilies: OpeningStats[] // grouped by family: the text before ":" in the opening name
  topOpeningLine?: string // e.g. "1. e4 c5 2. Nf3 d6 3. d4"
  gambitStats: GambitStats
  totalPlies: number
  coverage: DataCoverage
  hamduk?: { rank: number | null; profileUrl: string }
  /** Most-played named opponents (missing on wraps built before Phase 2). */
  topOpponents?: { name: string; games: number; wins: number; losses: number; draws: number }[]
  /** Built-in sample wrap: no links, never saved. */
  isDemo?: boolean
  /** Year in Review (Phase 3). Missing on wraps built before it. */
  openingsByColor?: { white: OpeningStats[]; black: OpeningStats[] }
  /** Standard games per ECO volume (A flank, B semi-open, C open, D closed, E Indian). */
  ecoSpread?: Record<"A" | "B" | "C" | "D" | "E", number>
  timeControlDetails?: TimeControlDetail[]
  /** Board puzzles for the interactive cards; missing on wraps made before them */
  quiz?: PlayQuiz
  /** Language the player chose for the story and the coach's note */
  language?: CoachLanguage
  /** AI coach's note (plan §7.5), written from aggregate stats. Missing when the AI was unavailable. */
  coachNote?: { headline: string; lines: string[]; rating?: string; mode: "coach" | "roast"; language?: CoachLanguage; model: string }
}

export interface DataCoverage {
  source: "full-season" | "recent-sample"
  gamesInSample: number
  seasonTotalGames: number
  hasPgn: boolean
  hasRatingHistory: boolean
  capped?: boolean // hit the fetch cap
  note?: string
}

export interface TimeControlRatingStats {
  timeControl: TimeControl
  games: number
  start: number
  end: number
  peak: number
  peakDate: string // ISO date (YYYY-MM-DD)
  low: number
  biggestGain: number
  biggestLoss: number
}

export interface TimeControlDetail {
  timeControl: TimeControl
  /** Average moves (plies / 2) over games with a known length */
  avgMoves: number | null
  /** Real clock time, summed over games with a measured duration */
  totalSec: number
  measuredGames: number
}

export interface DailyActivity {
  date: string // YYYY-MM-DD, player's local time
  games: number
  wins: number
  losses: number
  draws: number
}

export interface EndingsBreakdown {
  wins: Partial<Record<EndMethod, number>>
  losses: Partial<Record<EndMethod, number>>
  draws: Partial<Record<EndMethod, number>>
}

export interface GambitStats {
  games: number
  accepted: number
  declined: number
  wins: number
  winRate: number
}

export interface ChessWrapData extends ChessWrapDataV1Fields, ChessWrapDataV2Fields {
  // Wraps saved before v2 have no schemaVersion; reviveWrap() upgrades them on load
  // and sets `upgradedFrom: 1` so the UI can tell their numbers came from the old pipeline.
  schemaVersion: 2
  upgradedFrom?: 1
  year: number
  generatedAt: string
}

export type CoachLanguage = "english" | "pidgin"

/** Board puzzles from the player's own games (interactive cards). */
export interface PlayQuiz {
  /** The position they reached most often with them to move, and what they played there. */
  habit?: {
    fen: string
    times: number
    moveNumber: number
    color: "white" | "black"
    /** Their moves here, most played first: SAN, from/to squares, how often */
    moves: { san: string; from: string; to: string; count: number }[]
  }
  /** The position before their most recent checkmate: find the mate. */
  finisher?: {
    fen: string
    color: "white" | "black"
    /** Every mating move here, as from+to squares (e.g. "d1h5") */
    answers: string[]
    played: string
    opponent: string
    date: string
    moveNumber: number
    url?: string
  }
}

export interface WrapConfig {
  username: string
  platform: Platform
  year?: number
  startDate?: Date
  endDate?: Date
  narrationMode?: "coach" | "roast" | "neutral"
  /** Language of the AI coach's note */
  language?: CoachLanguage
  // "simple" = short, curated, Spotify-Wrapped-style pass through the highlights.
  // "comprehensive" = every slide, same visual style, for players who want the full picture.
  wrapMode?: "simple" | "comprehensive"
}

export interface PassportExtras {
  /** Chess.com profile photo (https only) */
  avatar?: string
  /** "Premium member", "Lichess Patron"… */
  membership?: string
  /** Chess.com league, e.g. "Legend" */
  league?: string
  followers?: number
  streamer?: boolean
  /** Every game on the account, not just this year */
  allTimeGames?: number
  /** Best rating ever, with its time control label */
  bestEver?: { rating: number; label: string }
  puzzleRating?: number
  /** Puzzle Rush (Chess.com) or Puzzle Storm (Lichess) best score */
  puzzleRace?: { name: string; score: number }
  /** Lichess: all-time hours played */
  hoursAllTime?: number
}
