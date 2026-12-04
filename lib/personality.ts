import type { ChessWrapData } from "./types"

/**
 * Rules-based chess personality (plan §7.4). Every player gets exactly one
 * archetype, chosen from measurable traits, with the reason shown in small
 * print. Computed at render time, so it works on old saved wraps too.
 */

export interface PersonalityTraits {
  games: number
  nightShare: number // games started 20:00–05:59
  weekendShare: number
  bulletShare: number
  timeoutWinShare: number // of wins
  avgMoves: number // 0 when unknown
  checksPerGame: number // 0 when unknown
  gambitShare: number
  drawRate: number
  comebackRate: number // % of games won right after a loss
  activeDays: number
}

export interface Personality {
  id: string
  name: string
  tagline: string
  reason: string
}

export function personalityTraits(data: ChessWrapData): PersonalityTraits {
  // Habits, time controls and endings are counted from the games we have, which
  // is the 20-game sample for Hamduk starter wraps; player totals may be bigger.
  const sample = data.timeControlBreakdown.reduce((s, t) => s + t.games, 0) || data.player.totalGames || 1
  const bullet = data.timeControlBreakdown.find((t) => t.timeControl === "bullet")?.games ?? 0
  const wins = data.timeControlBreakdown.reduce((s, t) => s + t.wins, 0)
  const draws = data.timeControlBreakdown.reduce((s, t) => s + t.draws, 0)
  const hasMoves = data.totalPlies > 0
  return {
    games: data.player.totalGames,
    nightShare: data.playHabits.nightGames / sample,
    weekendShare: data.playHabits.weekendGames / sample,
    bulletShare: bullet / sample,
    timeoutWinShare: wins > 0 ? (data.endings.wins.timeout ?? 0) / wins : 0,
    avgMoves: hasMoves ? data.playstyle.averageGameLength : 0,
    checksPerGame: hasMoves ? data.tacticalStats.totalChecksDelivered / sample : 0,
    gambitShare: data.gambitStats.games / sample,
    drawRate: draws / sample,
    comebackRate: data.playstyle.comebackRate,
    activeDays: data.player.activeDays ?? 0,
  }
}

const pct = (n: number) => `${Math.round(n * 100)}%`

interface Rule {
  id: string
  name: string
  tagline: string
  taglinePcm: string
  test: (t: PersonalityTraits) => boolean
  reason: (t: PersonalityTraits) => string
  reasonPcm: (t: PersonalityTraits) => string
}

// Checked in order; the first match wins. The last rule always matches.
const RULES: Rule[] = [
  {
    id: "agbero_hustler",
    name: "The Agbero Hustler",
    tagline: "Fast hands, faster clock. You win the race before the game is decided.",
    test: (t) => t.bulletShare >= 0.5 && t.timeoutWinShare >= 0.2,
    reason: (t) => `${pct(t.bulletShare)} of your games were bullet and ${pct(t.timeoutWinShare)} of your wins came on time.`,
    taglinePcm: "Fast hand, faster clock. You don win di race before di game finish.",
    reasonPcm: (t) => `${pct(t.bulletShare)} of your games na bullet and ${pct(t.timeoutWinShare)} of your wins come by time.`,
  },
  {
    id: "night_market_gambler",
    name: "The Night Market Gambler",
    tagline: "Late nights, loose pawns, big swings. You play for the story.",
    test: (t) => t.gambitShare >= 0.12 && t.nightShare >= 0.35,
    reason: (t) => `${pct(t.gambitShare)} of your games were gambits and ${pct(t.nightShare)} started after 8 pm.`,
    taglinePcm: "Late night, loose pawn, big swing. You dey play for di gist.",
    reasonPcm: (t) => `${pct(t.gambitShare)} of your games na gambit and ${pct(t.nightShare)} start after 8 pm.`,
  },
  {
    id: "danfo_driver",
    name: "The Danfo Driver",
    tagline: "No brakes. You check, you chase, you go straight for the king.",
    test: (t) => t.checksPerGame >= 4,
    reason: (t) => `You gave about ${t.checksPerGame.toFixed(1)} checks a game.`,
    taglinePcm: "No brake. You dey check, you dey chase, you dey go straight for di king.",
    reasonPcm: (t) => `You dey give about ${t.checksPerGame.toFixed(1)} checks every game.`,
  },
  {
    id: "third_mainland_planner",
    name: "The Third Mainland Planner",
    tagline: "Long bridge, long games. You're happy to grind it out to the end.",
    test: (t) => t.avgMoves >= 42,
    reason: (t) => `Your games lasted ${Math.round(t.avgMoves)} moves on average.`,
    taglinePcm: "Long bridge, long game. You fit grind am reach di end.",
    reasonPcm: (t) => `Your games dey last ${Math.round(t.avgMoves)} moves on average.`,
  },
  {
    id: "lagos_night_owl",
    name: "The Lagos Night Owl",
    tagline: "When the city sleeps, your board wakes up.",
    test: (t) => t.nightShare >= 0.45,
    reason: (t) => `${pct(t.nightShare)} of your games started after 8 pm.`,
    taglinePcm: "When di city sleep, your board go wake up.",
    reasonPcm: (t) => `${pct(t.nightShare)} of your games start after 8 pm.`,
  },
  {
    id: "zobo_cool",
    name: "The Zobo Cool",
    tagline: "A loss doesn't shake you. You come straight back and win the next one.",
    test: (t) => t.games >= 30 && t.comebackRate >= 55,
    reason: (t) => `You won ${Math.round(t.comebackRate)}% of the games you played right after a loss.`,
    taglinePcm: "Loss no dey shake you. You go come back win di next one.",
    reasonPcm: (t) => `You win ${Math.round(t.comebackRate)}% of di games wey you play right after you lose.`,
  },
  {
    id: "iron_grinder",
    name: "The Iron Grinder",
    tagline: "Rain or shine, you show up. Consistency is your opening.",
    test: (t) => t.activeDays >= 120,
    reason: (t) => `You played on ${t.activeDays} different days this year.`,
    taglinePcm: "Rain or sun, you go show face. Consistency na your opening.",
    reasonPcm: (t) => `You play for ${t.activeDays} different days dis year.`,
  },
  {
    id: "all_rounder",
    name: "The All-Rounder",
    tagline: "A bit of everything, and still finding your signature move.",
    test: () => true,
    reason: (t) =>
      t.weekendShare >= 0.4
        ? `No single habit stood out, though ${pct(t.weekendShare)} of your games were on weekends.`
        : "No single habit stood out: you mix it up.",
    taglinePcm: "Small of everything, and you still dey find your signature move.",
    reasonPcm: (t) =>
      t.weekendShare >= 0.4
        ? `No one habit stand out, but ${pct(t.weekendShare)} of your games na weekend.`
        : "No one habit stand out: you dey mix am.",
  },
]

export function personalityOf(data: ChessWrapData, pidgin = false): Personality {
  const t = personalityTraits(data)
  const rule = RULES.find((r) => r.test(t))!
  return pidgin
    ? { id: rule.id, name: rule.name, tagline: rule.taglinePcm, reason: rule.reasonPcm(t) }
    : { id: rule.id, name: rule.name, tagline: rule.tagline, reason: rule.reason(t) }
}

export const PERSONALITY_IDS = RULES.map((r) => r.id)
