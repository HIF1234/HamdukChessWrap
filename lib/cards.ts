import type { ChessWrapData, EndMethod, PlayQuiz, TimeControl } from "./types"
import { WRAP_YEAR } from "./constants"
import { mainRatingStats } from "./wrap-selectors"
import { personalityOf } from "./personality"
import { type HamdukBot, nearestBot, playBotUrl, hamdukUrl, strongestFreeBot } from "./hamduk"
import { isKnownOpening } from "./openings"

/**
 * The Wrap (plan §3.1): which cards show, in what order, and what they say.
 * Pure, so "never show 0, NaN or Unknown Opening" is unit-tested. A card
 * whose data is missing is simply not in the list.
 */

export type Narration = "coach" | "roast"

export interface CardTheme {
  bg: string
  fg: string
  accent: string
}

// Lagos palette (§6). Each pairing passes WCAG AA for its text sizes.
export const THEMES = {
  danfo: { bg: "#FFC20E", fg: "#000000", accent: "#000000" },
  adire: { bg: "#1D2A6E", fg: "#FFFFFF", accent: "#8FB3FF" },
  zobo: { bg: "#9E1B4F", fg: "#FFFFFF", accent: "#FFB3CB" },
  naija: { bg: "#008751", fg: "#FFFFFF", accent: "#FFFFFF" },
  suya: { bg: "#E4572E", fg: "#000000", accent: "#000000" },
  night: { bg: "#000000", fg: "#FFFFFF", accent: "#FFC20E" },
} satisfies Record<string, CardTheme>

interface Base {
  title: string // announced to screen readers
  theme: CardTheme
  footnote?: string
  /** The whole story in Nigerian Pidgin */
  pidgin?: boolean
  /** Someone else's wrap, opened from a shared link: questions are about the owner */
  friend?: boolean
  /** A question the player answers before the card reveals itself; the story waits for it. */
  ask?: { question: string; options: string[]; answer: string }
}

export type Card = Base &
  (
    | { id: "intro"; username: string; year: number; headline: string; isDemo: boolean }
    | { id: "games"; games: number; headline: string; detail?: string }
    | { id: "hamduk-rank"; rank: number; headline: string; profileUrl: string }
    | { id: "sound"; timeControl: TimeControl; share: number; headline: string; rows: { label: string; share: number }[] }
    | { id: "top-openings"; headline: string; rows: { name: string; games: number; winRate: number }[] }
    | { id: "top-opening"; name: string; games: number; winRate: number; line?: string; headline: string }
    | {
        id: "rating"
        timeControl: TimeControl
        start: number
        end: number
        peak: number
        peakDate: string
        headline: string
        detail: string
        /** The AI coach's line about the rating, when it arrived */
        coach?: string
        /** Up to 60 evenly spaced ratings for the sparkline */
        points: number[]
      }
    | { id: "when"; headline: string; hours: number[]; days: { day: string; games: number }[] }
    | { id: "rival"; name: string; record: string; games: number; headline: string; detail?: string }
    | { id: "scalp"; opponent: string; rating: number; moves?: number; url?: string; headline: string }
    | { id: "streaks"; winStreak: number; dayStreak: number; headline: string; detail: string }
    | { id: "endings"; headline: string; detail: string; rows: { label: string; count: number }[] }
    | { id: "personality"; name: string; tagline: string; reason: string }
    | { id: "your-move"; habit: NonNullable<PlayQuiz["habit"]>; headline: string }
    | { id: "finish-it"; finisher: NonNullable<PlayQuiz["finisher"]>; headline: string }
    | { id: "coach-note"; headline: string; lines: string[] }
    | {
        id: "bot-twin"
        bot: HamdukBot
        warmUp?: HamdukBot
        headline: string
        playUrl: string
        warmUpUrl?: string
      }
    | { id: "summary"; summary: SummaryModel }
    | { id: "outro"; headline: string; detail: string; playUrl: string }
  )

export type CardId = Card["id"]

export interface SummaryModel {
  username: string
  year: number
  platformLabel: string
  stats: { label: string; value: string }[]
  listTitle: string
  list: string[]
  secondTitle: string
  second: string[]
  personality: string
  isDemo: boolean
}

const fmt = (n: number) => Math.round(n).toLocaleString("en-US")
const TC_LABEL: Record<TimeControl, string> = { bullet: "Bullet", blitz: "Blitz", rapid: "Rapid", classical: "Classical" }
/** Chess.com has no live classical: its "classical" bucket is Daily (correspondence) chess. */
function tcLabel(data: ChessWrapData, tc: TimeControl): string {
  return tc === "classical" && data.player.platform === "chess.com" && !data.isDemo ? "Daily" : TC_LABEL[tc]
}

function formatDay(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })
}

function hourLabel(h: number): string {
  if (h === 0) return "midnight"
  if (h === 12) return "noon"
  return h < 12 ? `${h} am` : `${h - 12} pm`
}

const ENDING_LABEL: Partial<Record<EndMethod, string>> = {
  checkmate: "Checkmate",
  resignation: "Resignation",
  timeout: "On time",
  abandoned: "Opponent left",
  other: "Other",
}

function downsample(values: number[], max: number): number[] {
  if (values.length <= max) return values
  const step = (values.length - 1) / (max - 1)
  return Array.from({ length: max }, (_, i) => values[Math.round(i * step)])
}

export function narrationOf(data: ChessWrapData): Narration {
  return data.aiInsights.roastMode ? "roast" : "coach"
}

export function platformName(data: ChessWrapData): string {
  if (data.isDemo) return "Sample wrap"
  return data.player.platform === "chess.com" ? "Chess.com" : data.player.platform === "lichess" ? "Lichess" : "Hamduk Chess"
}

/** The player's rating for the bot twin: main time control, or the Hamduk profile rating. */
function twinRating(data: ChessWrapData): number | null {
  return mainRatingStats(data)?.end || data.player.currentRating || null
}

export function summaryModel(data: ChessWrapData): SummaryModel {
  const p = data.player
  const main = mainRatingStats(data)
  const hours = Math.round(data.timeOnBoard.totalSec / 3600)
  const stats = [
    { label: "Games", value: fmt(p.totalGames) },
    { label: "Win rate", value: `${Math.round(p.winRate)}%` },
  ]
  if (main && main.peak > 0) stats.push({ label: `Peak ${tcLabel(data, main.timeControl).toLowerCase()}`, value: fmt(main.peak) })
  else if (p.currentRating > 0) stats.push({ label: "Rating", value: fmt(p.currentRating) })
  const sampleGames = data.timeControlBreakdown.reduce((n, t) => n + t.games, 0)
  // Same rule as the games card: only when most games had a clock to measure.
  const hoursMeaningful = data.timeOnBoard.measuredGames >= sampleGames * 0.5
  if (hours >= 1 && hoursMeaningful && data.coverage.source === "full-season") stats.push({ label: "Hours played", value: fmt(hours) })
  else stats.push({ label: "Best win streak", value: fmt(p.longestWinStreak) })
  if (stats.length < 4) stats.push({ label: "Days at the board", value: fmt(p.activeDays ?? 0) })

  const openings = data.openingFamilies.filter((o) => isKnownOpening(o.name)).slice(0, 5)
  const tcs = [...data.timeControlBreakdown].sort((a, b) => b.games - a.games)
  const opponents = (data.topOpponents ?? (data.rivalryStats.rival ? [data.rivalryStats.rival] : [])).slice(0, 5)

  const [listTitle, list] =
    openings.length >= 3
      ? ["Top openings", openings.map((o) => o.name)]
      : ["Top time controls", tcs.map((t) => `${tcLabel(data, t.timeControl)} · ${fmt(t.games)}`)]
  const [secondTitle, second] =
    opponents.length > 0
      ? ["Top rivals", opponents.map((o) => o.name)]
      : listTitle === "Top openings"
        ? ["Top time controls", tcs.map((t) => `${tcLabel(data, t.timeControl)} · ${fmt(t.games)}`)]
        : ["", []]

  return {
    username: p.username,
    year: data.year || WRAP_YEAR,
    platformLabel: platformName(data),
    stats: stats.slice(0, 4),
    listTitle,
    list,
    secondTitle,
    second,
    personality: personalityOf(data).name,
    isDemo: Boolean(data.isDemo),
  }
}

/** Stable shuffle, so the same wrap always shows its options in the same order. */
function shuffled<T>(items: T[], seed: string): T[] {
  let h = 2166136261
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0
    const j = h % (i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Round to two significant figures so the wrong answers look like real guesses. */
function roundNice(n: number): number {
  if (n < 20) return Math.max(1, Math.round(n))
  const mag = 10 ** (Math.floor(Math.log10(n)) - 1)
  return Math.round(n / mag) * mag
}

export function gamesGuessOptions(total: number, seed: string): string[] {
  const options = new Set<number>([total])
  for (const f of [0.45, 1.7, 2.8, 0.25, 4]) {
    if (options.size >= 4) break
    const v = roundNice(total * f)
    if (v !== total && v > 0) options.add(v)
  }
  let extra = total + 7
  while (options.size < 4) options.add(extra++)
  return shuffled([...options], seed).map((n) => fmt(n))
}

const FAMOUS_OPENINGS = ["Sicilian Defense", "Italian Game", "Queen's Gambit", "French Defense", "Caro-Kann Defense", "London System", "Ruy Lopez", "King's Indian Defense", "Scandinavian Defense", "English Opening"]

export function openingGuessOptions(names: string[], seed: string): string[] {
  const options = names.slice(0, 4)
  for (const f of FAMOUS_OPENINGS) {
    if (options.length >= 4) break
    if (!options.includes(f)) options.push(f)
  }
  return shuffled(options, seed)
}

/** The time of day with the most games, in the player's local time. */
export const DAY_PARTS = ["Morning (5 am–noon)", "Afternoon (noon–5 pm)", "Evening (5–8 pm)", "Night (8 pm–5 am)"] as const
/** The part of the day holding the player's busiest hour, the same hour the card names as their peak. */
export function dayPartOf(hour: number): (typeof DAY_PARTS)[number] {
  return DAY_PARTS[hour >= 5 && hour < 12 ? 0 : hour >= 12 && hour < 17 ? 1 : hour >= 17 && hour < 20 ? 2 : 3]
}

/** Real opponents from the wrap to sit beside the rival as wrong answers. */
function rivalOptions(data: ChessWrapData, rival: string): string[] | undefined {
  const r = data.rivalryStats
  const names = [
    r.nemesis?.name,
    r.favoriteVictim?.name,
    r.highestRatedOpponentBeaten?.name,
    r.highestRatedOpponentFaced?.name,
    r.biggestUpsetWin?.opponent,
    r.biggestUpsetLoss?.opponent,
  ].filter((n): n is string => Boolean(n) && n !== rival)
  const decoys = [...new Set(names)].slice(0, 3)
  return decoys.length === 3 ? shuffled([rival, ...decoys], `${data.player.username}-rival`) : undefined
}

export function languageOf(data: ChessWrapData) {
  return data.language ?? data.coachNote?.language ?? "english"
}

export function buildCards(data: ChessWrapData, narration: Narration = narrationOf(data), opts: { friend?: boolean } = {}): Card[] {
  const roast = narration === "roast"
  const pcm = languageOf(data) === "pidgin"
  const friend = Boolean(opts.friend) && !data.isDemo
  /** English or Pidgin */
  const say = (en: string, pg: string) => (pcm ? pg : en)
  /** Same, for the owner or for a friend viewing a shared link */
  const ask = (en: string, pg: string, enFriend: string, pgFriend: string) => (friend ? say(enFriend, pgFriend) : say(en, pg))
  const u = data.player.username
  const p = data.player
  const year = data.year || WRAP_YEAR
  const sampleNote =
    data.coverage.source === "recent-sample" ? `From your last ${data.coverage.gamesInSample} games` : undefined
  const sampleGames = data.timeControlBreakdown.reduce((s, t) => s + t.games, 0)
  const cards: Card[] = []

  // 1. Intro
  cards.push({
    id: "intro",
    title: "Your year is ready",
    theme: THEMES.danfo,
    username: p.username,
    year,
    isDemo: Boolean(data.isDemo),
    headline: data.isDemo
      ? say(`This is a sample wrap. Here's what ${year} on the board looks like.`, `Na sample wrap be dis. See how ${year} for board fit look.`)
      : friend
        ? say(`${p.username}'s ${year} on the board. Think you know their chess?`, `${p.username} im ${year} for board. You think say you sabi im chess?`)
        : roast
        ? say(`${p.username}, we watched your ${year}. Let's talk.`, `${p.username}, we don watch your ${year}. Make we talk.`)
        : say(`${p.username}, your ${year} on the board is ready.`, `${p.username}, your ${year} for board don ready.`),
  })

  // 2. Games played
  if (p.totalGames > 0) {
    const moves = data.coverage.source === "full-season" ? data.activityStats.totalMovesPlayed : 0
    const measured = data.timeOnBoard.measuredGames
    const hours = Math.round(data.timeOnBoard.totalSec / 3600)
    const parts: string[] = []
    if (moves > 0) parts.push(`${fmt(moves)} moves`)
    if (hours >= 1 && measured >= sampleGames * 0.5 && data.coverage.source === "full-season") {
      parts.push(say(`about ${fmt(hours)} hours on the clock`, `about ${fmt(hours)} hours for clock`))
    }
    cards.push({
      id: "games",
      title: "Games played",
      theme: THEMES.adire,
      games: p.totalGames,
      ask:
        p.totalGames >= 10
          ? {
              question: ask(
                `How many games do you think you played in ${year}?`,
                `How many games you think say you play for ${year}?`,
                `How many games do you think ${u} played in ${year}?`,
                `How many games you think say ${u} play for ${year}?`,
              ),
              options: gamesGuessOptions(p.totalGames, `${p.username}-games`),
              answer: fmt(p.totalGames),
            }
          : undefined,
      headline: roast
        ? say(`${fmt(p.totalGames)} games. Your chair deserves a medal.`, `${fmt(p.totalGames)} games. Your chair suppose collect medal.`)
        : say(`You sat down for ${fmt(p.totalGames)} game${p.totalGames === 1 ? "" : "s"}.`, `You siddon play ${fmt(p.totalGames)} game${p.totalGames === 1 ? "" : "s"}.`),
      detail: parts.length ? say(`That's ${parts.join(" and ")}.`, `Na ${parts.join(" and ")} be dat.`) : undefined,
    })
  }

  // Hamduk Chess players: leaderboard rank
  if (data.hamduk?.rank) {
    cards.push({
      id: "hamduk-rank",
      title: "Hamduk Chess leaderboard",
      theme: THEMES.naija,
      rank: data.hamduk.rank,
      headline: say(`#${fmt(data.hamduk.rank)} on the Hamduk Chess leaderboard.`, `#${fmt(data.hamduk.rank)} for Hamduk Chess leaderboard.`),
      profileUrl: data.hamduk.profileUrl,
    })
  }

  // 3. Your sound
  const tcs = [...data.timeControlBreakdown].filter((t) => t.games > 0).sort((a, b) => b.games - a.games)
  if (tcs.length > 0 && sampleGames > 0) {
    const top = tcs[0]
    const share = top.games / sampleGames
    cards.push({
      id: "sound",
      title: "Your sound",
      theme: THEMES.zobo,
      timeControl: top.timeControl,
      share,
      headline: roast
        ? say(
            `${tcLabel(data, top.timeControl)}, ${Math.round(share * 100)}% of the time. Commitment issues? Never heard of them.`,
            `${tcLabel(data, top.timeControl)}, ${Math.round(share * 100)}% of di time. You no dey change hand at all.`,
          )
        : say(
            `${tcLabel(data, top.timeControl)} was your sound this year: ${Math.round(share * 100)}% of your games.`,
            `${tcLabel(data, top.timeControl)} na your sound dis year: ${Math.round(share * 100)}% of your games.`,
          ),
      rows: tcs.map((t) => ({ label: tcLabel(data, t.timeControl), share: t.games / sampleGames })),
      footnote: sampleNote,
    })
  }

  // 4–5. Openings (need full game records)
  const families = data.openingFamilies.filter((o) => isKnownOpening(o.name))
  if (families.length >= 3) {
    cards.push({
      id: "top-openings",
      title: "Your top openings",
      theme: THEMES.naija,
      headline: say("Your top openings", "Di openings wey you play pass"),
      ask: {
        question: ask("Which opening did you play the most?", "Which opening you play pass?", `Which opening did ${u} play the most?`, `Which opening ${u} play pass?`),
        options: openingGuessOptions(
          families.map((o) => o.name),
          `${p.username}-openings`,
        ),
        answer: families[0].name,
      },
      rows: families.slice(0, 5).map((o) => ({ name: o.name, games: o.games, winRate: o.winRate })),
    })
  }
  const topFamily = families[0]
  if (topFamily && topFamily.games >= 3) {
    cards.push({
      id: "top-opening",
      title: "Your number one opening",
      theme: THEMES.suya,
      name: topFamily.name,
      games: topFamily.games,
      winRate: topFamily.winRate,
      line: data.topOpeningLine,
      headline: roast
        ? say(
            `${topFamily.name}, ${fmt(topFamily.games)} times. Your opponents could play it for you by now.`,
            `${topFamily.name}, ${fmt(topFamily.games)} times. Your opponents fit play am for you by now.`,
          )
        : data.topOpeningLine
          ? say(
              `${topFamily.name}, ${fmt(topFamily.games)} times. ${data.topOpeningLine} lives in your fingers.`,
              `${topFamily.name}, ${fmt(topFamily.games)} times. ${data.topOpeningLine} don enter your hand.`,
            )
          : `${topFamily.name}, ${fmt(topFamily.games)} times.`,
    })
  }

  // Interactive: the position they reach most often. What do they play?
  const habit = data.quiz?.habit
  if (habit && habit.times >= 3 && habit.moves.length > 0) {
    cards.push({
      id: "your-move",
      title: "What do you play here?",
      theme: THEMES.night,
      habit,
      headline: ask(
        `You've been here ${fmt(habit.times)} times. What do you play?`,
        `You don reach here ${fmt(habit.times)} times. Wetin you dey play?`,
        `${u} has been here ${fmt(habit.times)} times. What do they play?`,
        `${u} don reach here ${fmt(habit.times)} times. Wetin e dey play?`,
      ),
    })
  }

  // 6. Rating journey (≥ 10 rated games in the main time control)
  const main = mainRatingStats(data)
  if (main && main.games >= 10 && main.start > 0 && main.end > 0) {
    const delta = main.end - main.start
    const tc = tcLabel(data, main.timeControl).toLowerCase()
    cards.push({
      id: "rating",
      title: "Your rating journey",
      theme: THEMES.adire,
      timeControl: main.timeControl,
      start: main.start,
      end: main.end,
      peak: main.peak,
      peakDate: main.peakDate,
      points: downsample(
        data.ratingProgression.filter((r) => r.timeControl === main.timeControl).map((r) => r.rating),
        60,
      ),
      headline: say(`${fmt(main.start)} → ${fmt(main.end)} in ${tc}.`, `${fmt(main.start)} → ${fmt(main.end)} for ${tc}.`),
      coach: !data.isDemo && data.coachNote?.rating ? data.coachNote.rating : undefined,
      detail:
        roast && delta < 0
          ? say(
              `Down ${fmt(-delta)}. The rating went on holiday. Peak ${fmt(main.peak)} on ${formatDay(main.peakDate)}, though.`,
              `E drop ${fmt(-delta)}. Rating go holiday. But you reach ${fmt(main.peak)} on ${formatDay(main.peakDate)}.`,
            )
          : say(`Peak ${fmt(main.peak)} on ${formatDay(main.peakDate)}.`, `Di highest: ${fmt(main.peak)} on ${formatDay(main.peakDate)}.`),
    })
  }

  // 7. When you play (≥ 20 games)
  if (sampleGames >= 20) {
    const h = data.playHabits
    const night = h.nightGames / sampleGames
    const weekend = h.weekendGames / sampleGames
    const hours = new Array(24).fill(0)
    for (const x of h.hourlyDistribution) hours[x.hour] = x.games
    // Always name the busiest hour: it's the answer to the card's question.
    const peak = say(`Your busiest hour: ${hourLabel(h.mostActiveHour)}.`, `Your busiest hour: ${hourLabel(h.mostActiveHour)}.`)
    const flavour =
      night >= 0.4
        ? roast
          ? say(`${Math.round(night * 100)}% of your games started after 8 pm. Sleep is also a skill.`, `${Math.round(night * 100)}% of your games start after 8 pm. Sleep sef na skill.`)
          : say(`Night owl: ${Math.round(night * 100)}% of your games started after 8 pm.`, `Night owl: ${Math.round(night * 100)}% of your games start after 8 pm.`)
        : weekend >= 0.4
          ? say(
              `Weekend warrior: ${Math.round(weekend * 100)}% of your games were on Saturdays and Sundays.`,
              `Weekend warrior: ${Math.round(weekend * 100)}% of your games na Saturday and Sunday.`,
            )
          : null
    const headline =
      flavour ? `${peak} ${flavour}` : say(`Your favourite time: around ${hourLabel(h.mostActiveHour)} on ${h.mostActiveDay}s.`, `Your best time: around ${hourLabel(h.mostActiveHour)} on ${h.mostActiveDay}s.`)
    cards.push({
      id: "when",
      title: "When you play",
      theme: THEMES.night,
      headline,
      ask: {
        question: ask("When do you play the most?", "When you dey play pass?", `When does ${u} play the most?`, `When ${u} dey play pass?`),
        options: [...DAY_PARTS],
        answer: dayPartOf(h.mostActiveHour),
      },
      hours,
      days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((day) => ({
        day,
        games: h.dayOfWeekDistribution.find((d) => d.day === day)?.games ?? 0,
      })),
      footnote: sampleNote,
    })
  }

  // 8. Rival (≥ 3 games)
  const rival = data.rivalryStats.rival
  if (rival && rival.games >= 3) {
    const nemesis = data.rivalryStats.nemesis
    cards.push({
      id: "rival",
      title: "Your rival",
      theme: THEMES.zobo,
      name: rival.name,
      games: rival.games,
      record: `${rival.wins}–${rival.losses}–${rival.draws}`,
      ask: (() => {
        const options = rivalOptions(data, rival.name)
        return options
          ? {
              question: ask("Who did you play the most this year?", "Who you play pass dis year?", `Who did ${u} play the most this year?`, `Who ${u} play pass dis year?`),
              options,
              answer: rival.name,
            }
          : undefined
      })(),
      headline: say(
        `Your rival: ${rival.name}. ${fmt(rival.games)} games, ${rival.wins}–${rival.losses}–${rival.draws}.`,
        `Your rival na ${rival.name}. ${fmt(rival.games)} games, ${rival.wins}–${rival.losses}–${rival.draws}.`,
      ),
      detail:
        nemesis && nemesis.name !== rival.name
          ? say(
              `Your nemesis: ${nemesis.name}, ${nemesis.wins}–${nemesis.losses}–${nemesis.draws}. ${roast ? "They live in your head rent-free." : "Next year."}`,
              `Di person wey dey worry you: ${nemesis.name}, ${nemesis.wins}–${nemesis.losses}–${nemesis.draws}. ${roast ? "E don pay house rent for your head." : "Next year na your turn."}`,
            )
          : undefined,
      footnote: sampleNote,
    })
  }

  // 9. Biggest scalp (≥ 1 win against a rated opponent)
  const best = data.highlights.find((h) => h.type === "best")
  if (best && best.game.opponentRating > 0) {
    const g = best.game
    const opponent = g.userColor === "white" ? g.black : g.white
    const moves = g.plies ? Math.ceil(g.plies / 2) : undefined
    cards.push({
      id: "scalp",
      title: "Your biggest scalp",
      theme: THEMES.danfo,
      opponent,
      rating: g.opponentRating,
      moves,
      url: data.isDemo ? undefined : g.gameUrl || undefined,
      headline: moves
        ? say(`You beat a ${fmt(g.opponentRating)} in ${moves} moves.`, `You beat person wey get ${fmt(g.opponentRating)} for ${moves} moves.`)
        : say(`You beat a ${fmt(g.opponentRating)}.`, `You beat person wey get ${fmt(g.opponentRating)}.`),
      footnote: sampleNote,
    })
  }

  // Interactive: the position before their most recent clear checkmate.
  const finisher = data.quiz?.finisher
  if (finisher && finisher.answers.length > 0) {
    cards.push({
      id: "finish-it",
      title: "Finish it",
      theme: THEMES.night,
      finisher,
      headline: friend
        ? say(`${u} checkmated someone from here. Can you find the move?`, `${u} checkmate person from here. You fit find di move?`)
        : roast
          ? say("You found this once. Can you find it again?", "You find am before. You fit find am again?")
          : say("You checkmated someone from here. Find the move.", "You checkmate person from here. Find di move."),
    })
  }

  // 10. Streaks
  if (p.longestWinStreak >= 1 || (p.longestStreakDays ?? 0) >= 1) {
    const ws = p.longestWinStreak
    const ds = p.longestStreakDays ?? 0
    cards.push({
      id: "streaks",
      title: "Your streaks",
      theme: THEMES.naija,
      winStreak: ws,
      dayStreak: ds,
      headline:
        ws >= 2
          ? say(`${ws} wins in a row.`, `${ws} wins back to back.`)
          : roast
            ? say("Win streaks: still loading.", "Win streak: e still dey load.")
            : say("Every streak starts with one win.", "Every streak dey start with one win."),
      detail:
        ds >= 2
          ? say(`${ds} days straight at the board.`, `${ds} days straight for board.`)
          : say(`${fmt(p.activeDays ?? 0)} days at the board this year.`, `${fmt(p.activeDays ?? 0)} days for board dis year.`),
      footnote: sampleNote,
    })
  }

  // 11. How you win
  const winEndings = Object.entries(data.endings.wins)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([m, n]) => ({ method: m as EndMethod, count: n as number }))
    .sort((a, b) => b.count - a.count)
  const totalWins = winEndings.reduce((s, e) => s + e.count, 0)
  if (totalWins >= 3 && winEndings[0].method !== "other") {
    const top = winEndings[0]
    const bulletHeavy = (data.timeControlBreakdown.find((t) => t.timeControl === "bullet")?.games ?? 0) / sampleGames >= 0.4
    const how: Partial<Record<EndMethod, string>> = pcm
      ? {
          timeout: bulletHeavy ? "by time. Bullet wahala." : "by time. Clock na your teammate.",
          checkmate: "by checkmate. You dey finish work.",
          resignation: "by resignation. Dem see am coming.",
          abandoned: "because your opponent run comot. Scary.",
        }
      : {
          timeout: bulletHeavy ? "on time. Bullet menace." : "on time. The clock is your teammate.",
          checkmate: "by checkmate. You finish the job.",
          resignation: "by resignation. They saw it coming.",
          abandoned: "because your opponent left. Scary.",
        }
    cards.push({
      id: "endings",
      title: "How you win",
      theme: THEMES.suya,
      headline: say(
        `${fmt(top.count)} of your ${fmt(totalWins)} wins came ${how[top.method] ?? "this way."}`,
        `${fmt(top.count)} of your ${fmt(totalWins)} wins come ${how[top.method] ?? "dis way."}`,
      ),
      detail: say("How your wins ended", "How your wins take end"),
      rows: winEndings
        .filter((e) => ENDING_LABEL[e.method])
        .map((e) => ({ label: ENDING_LABEL[e.method]!, count: e.count })),
      footnote: sampleNote,
    })
  }

  // 12. Chess personality
  const persona = personalityOf(data, pcm)
  cards.push({
    id: "personality",
    title: "Your chess personality",
    theme: THEMES.adire,
    name: persona.name,
    tagline: persona.tagline,
    reason: persona.reason,
  })

  // 12b. The AI coach's take, when it arrived (never on the sample wrap)
  if (data.coachNote && !data.isDemo) {
    cards.push({
      id: "coach-note",
      title: "Coach's take",
      theme: THEMES.zobo,
      headline: data.coachNote.headline,
      lines: data.coachNote.lines.slice(0, 3),
    })
  }

  // 13. Hamduk bot twin
  const rating = twinRating(data)
  const bot = rating ? nearestBot(rating) : strongestFreeBot()
  const warmUp = bot.tier === "plus" ? strongestFreeBot() : undefined
  cards.push({
    id: "bot-twin",
    title: "Your Hamduk bot twin",
    theme: THEMES.naija,
    bot,
    warmUp,
    headline: rating
      ? say(
          `Your rating twin is ${bot.name} (${bot.rating}) from ${bot.hometown}: ${bot.catchphrase.toLowerCase()}. Think you can beat ${bot.name}?`,
          `Your rating twin na ${bot.name} (${bot.rating}) from ${bot.hometown}: ${bot.catchphrase.toLowerCase()}. You think say you fit beat ${bot.name}?`,
        )
      : say(
          `Meet ${bot.name} from ${bot.hometown}: ${bot.catchphrase.toLowerCase()}. Think you can win?`,
          `Meet ${bot.name} from ${bot.hometown}: ${bot.catchphrase.toLowerCase()}. You think say you fit win?`,
        ),
    playUrl: playBotUrl(bot),
    warmUpUrl: warmUp ? playBotUrl(warmUp) : undefined,
  })

  // 14. Summary
  // Black frame around the yellow card, so the card itself reads as the thing you save.
  cards.push({ id: "summary", title: "Your year in one card", theme: THEMES.night, summary: summaryModel(data) })

  // 15. Outro
  const hamdukPlayer = p.platform === "hamduk"
  cards.push({
    id: "outro",
    title: "That's the short version",
    theme: THEMES.night,
    headline: friend ? say("Now it's your turn.", "Now na your turn.") : say("That's the short version.", "Na di short version be dat."),
    detail: friend
      ? say(
          "Make your own wrap in a minute. Chess.com, Lichess or Hamduk Chess. Free.",
          "Make your own wrap for one minute. Chess.com, Lichess or Hamduk Chess. Free.",
        )
      : hamdukPlayer
      ? data.coverage.source === "recent-sample"
        ? say("Your full Hamduk wrap unlocks as you play more. Play your next game.", "Your full Hamduk wrap go open as you dey play more. Play your next game.")
        : say("Same time next year? Your next game is one tap away.", "Same time next year? Your next game dey one tap away.")
      : say(
          "Bring your game home: try the Nigerian bots on Hamduk Chess. Free, no sign-up.",
          "Bring your game come house: try di Nigerian bots for Hamduk Chess. Free, no sign-up.",
        ),
    playUrl: hamdukUrl("/", "outro"),
  })

  return pcm || friend ? cards.map((c) => ({ ...c, pidgin: pcm || undefined, friend: friend || undefined })) : cards
}
