import type { SupabaseClient } from "@supabase/supabase-js"
import type { ChessWrapData, OpeningStats, TimeControl, TimeControlRatingStats } from "./types"
import { WRAP_YEAR } from "./constants"
import { openingGroup } from "./openings"

/**
 * Supabase save/load for share links. The client is created lazily and only
 * when env vars exist, so a fresh clone or a preview deploy without Supabase
 * still builds and generates wraps; only sharing is disabled.
 */

let client: SupabaseClient | null | undefined

export function isSharingEnabled(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
}

async function getClient(): Promise<SupabaseClient | null> {
  if (client !== undefined) return client
  if (!isSharingEnabled()) {
    client = null
    return client
  }
  const { createBrowserClient } = await import("@supabase/ssr")
  client = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
  return client
}

export class SharingDisabledError extends Error {
  constructor() {
    super("Sharing isn't set up on this deployment.")
    this.name = "SharingDisabledError"
  }
}

export async function saveWrap(username: string, platform: string, mode: string, data: ChessWrapData): Promise<string> {
  const supabase = await getClient()
  if (!supabase) throw new SharingDisabledError()
  // The id is made here, not read back: the table has no public SELECT, so
  // nobody can list wraps. The id itself (an unguessable uuid) is the share link.
  const id = crypto.randomUUID()
  const { error } = await supabase.from("chess_wraps").insert([{ id, username, platform, narration_mode: mode, data }])
  if (error) throw error
  return id
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Retries a few times with backoff; the wrap is already on screen, so this never blocks it. */
export async function saveWrapWithRetry(
  username: string,
  platform: string,
  mode: string,
  data: ChessWrapData,
  attempts = 3,
): Promise<string> {
  let lastError: unknown
  for (let i = 0; i < attempts; i++) {
    try {
      return await saveWrap(username, platform, mode, data)
    } catch (error) {
      if (error instanceof SharingDisabledError) throw error
      lastError = error
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i))
    }
  }
  throw lastError
}

export async function getWrapById(id: string): Promise<{ data: ChessWrapData; narrationMode: string } | null> {
  if (!UUID.test(id)) return null
  const supabase = await getClient()
  if (!supabase) return null
  // get_chess_wrap returns one wrap by id (see supabase/migrations).
  const { data: rows, error } = await supabase.rpc("get_chess_wrap", { wrap_id: id })
  const data = Array.isArray(rows) ? rows[0] : rows
  if (error || !data) return null
  return { data: reviveWrap(data.data), narrationMode: data.narration_mode }
}

// ---------- reviving saved JSON ----------

const toDate = (v: unknown): Date => (v instanceof Date ? v : new Date(v as string))
const toDateOpt = (v: unknown): Date | undefined => (v == null ? undefined : toDate(v))

function deriveRatingByTimeControl(data: any): TimeControlRatingStats[] {
  const byTc = new Map<TimeControl, { date: Date; rating: number }[]>()
  for (const p of data.ratingProgression ?? []) {
    const list = byTc.get(p.timeControl) ?? []
    list.push({ date: p.date, rating: p.rating })
    byTc.set(p.timeControl, list)
  }
  return [...byTc.entries()].map(([timeControl, points]) => {
    const peakPoint = points.reduce((a, b) => (b.rating > a.rating ? b : a))
    return {
      timeControl,
      games: data.timeControlBreakdown?.find((t: any) => t.timeControl === timeControl)?.games ?? points.length,
      start: points[0].rating,
      end: points[points.length - 1].rating,
      peak: peakPoint.rating,
      peakDate: peakPoint.date.toISOString().slice(0, 10),
      low: Math.min(...points.map((p) => p.rating)),
      biggestGain: 0, // unknown for old wraps
      biggestLoss: 0,
    }
  })
}

function deriveFamilies(topOpenings: OpeningStats[]): OpeningStats[] {
  const map = new Map<string, OpeningStats>()
  for (const o of topOpenings) {
    const name = openingGroup(o.name)
    const f = map.get(name) ?? { ...o, name, games: 0, wins: 0, losses: 0, draws: 0, asWhite: 0, asBlack: 0 }
    f.games += o.games
    f.wins += o.wins
    f.losses += o.losses
    f.draws += o.draws
    f.asWhite = (f.asWhite ?? 0) + (o.asWhite ?? 0)
    f.asBlack = (f.asBlack ?? 0) + (o.asBlack ?? 0)
    map.set(name, f)
  }
  return [...map.values()]
    .map((f) => ({ ...f, winRate: f.games ? Math.round((f.wins / f.games) * 1000) / 10 : 0 }))
    .sort((a, b) => b.games - a.games)
}

/**
 * Turns a wrap loaded from JSON back into ChessWrapData: restores Date objects
 * and, for wraps saved before schema v2, fills the new fields with honest
 * defaults so old share links keep rendering.
 */
export function reviveWrap(raw: any): ChessWrapData {
  const d: any = structuredClone(raw)

  const p = d.player ?? {}
  p.firstGameDate = toDateOpt(p.firstGameDate)
  p.lastGameDate = toDateOpt(p.lastGameDate)
  if (p.bestWin) p.bestWin.date = toDate(p.bestWin.date)
  if (p.worstLoss) p.worstLoss.date = toDate(p.worstLoss.date)
  d.ratingProgression = (d.ratingProgression ?? []).map((r: any) => ({ ...r, date: toDate(r.date) }))
  d.highlights = (d.highlights ?? []).map((h: any) => {
    const game = { ...h.game, date: toDate(h.game.date) }
    // v1 linked every Lichess highlight to a Chess.com URL.
    if (p.platform === "lichess" && (!game.gameUrl || game.gameUrl.includes("chess.com"))) {
      game.gameUrl = `https://lichess.org/${game.id}`
    }
    return { ...h, game }
  })
  d.achievements = (d.achievements ?? []).map((a: any) => ({ ...a, earnedAt: toDate(a.earnedAt) }))
  if (d.activityStats?.milestoneGames) {
    d.activityStats.milestoneGames = d.activityStats.milestoneGames.map((m: any) => ({ ...m, date: toDate(m.date) }))
  }
  d.dateRange = d.dateRange
    ? { start: toDate(d.dateRange.start), end: toDate(d.dateRange.end) }
    : { start: new Date(WRAP_YEAR, 0, 1), end: new Date(WRAP_YEAR, 0, 1) }
  // v1 sorted Lichess games newest-first, so its range could be reversed.
  if (d.dateRange.start > d.dateRange.end) d.dateRange = { start: d.dateRange.end, end: d.dateRange.start }

  if (d.schemaVersion === 2) return d as ChessWrapData

  const tcBreakdown: any[] = d.timeControlBreakdown ?? []
  const mainTc = tcBreakdown.reduce((a: any, b: any) => (!a || b.games > a.games ? b : a), null)
  const totalGames = p.totalGames ?? 0

  return {
    ...d,
    schemaVersion: 2,
    upgradedFrom: 1,
    year: d.dateRange.end.getFullYear?.() || WRAP_YEAR,
    generatedAt: "",
    tacticalStats: d.tacticalStats ?? {},
    activityStats: d.activityStats ?? { milestoneGames: [] },
    rivalryStats: d.rivalryStats ?? {},
    firstMoveStats: d.firstMoveStats ?? [],
    dailyActivity: [],
    endings: { wins: {}, losses: {}, draws: {} },
    timeOnBoard: { totalSec: 0, measuredGames: 0 },
    mainTimeControl: mainTc?.timeControl ?? null,
    ratingByTimeControl: deriveRatingByTimeControl(d),
    openingFamilies: deriveFamilies(d.topOpenings ?? []),
    gambitStats: { games: 0, accepted: 0, declined: 0, wins: 0, winRate: 0 },
    totalPlies: 0,
    coverage: {
      source: "full-season",
      gamesInSample: totalGames,
      seasonTotalGames: totalGames,
      hasPgn: true,
      hasRatingHistory: true,
      note: "Made with an earlier version of Chess Wrap; some newer stats aren't available.",
    },
  } as ChessWrapData
}
