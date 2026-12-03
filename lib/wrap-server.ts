import { cache } from "react"
import type { ChessWrapData } from "./types"
import { reviveWrap } from "./wrap-store"
import { summaryModel } from "./cards"
import { personalityOf } from "./personality"

export const WRAP_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface SavedWrap {
  id: string
  /** Saved JSON, as stored: revive it with reviveWrap where Dates are needed. */
  raw: unknown
  data: ChessWrapData
}

/**
 * Server side: one saved wrap by id, through get_chess_wrap (the table has no
 * public SELECT). Saved wraps never change, so the CDN may keep them a day.
 */
export const loadSavedWrap = cache(async (id: string): Promise<SavedWrap | null> => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key || !WRAP_ID_RE.test(id)) return null
  try {
    const res = await fetch(`${url}/rest/v1/rpc/get_chess_wrap`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ wrap_id: id }),
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(8_000),
    })
    if (!res.ok) return null
    const rows = (await res.json()) as { data: unknown }[]
    const row = Array.isArray(rows) ? rows[0] : null
    if (!row?.data) return null
    return { id, raw: row.data, data: reviveWrap(row.data) }
  } catch {
    return null
  }
})

/** Link-preview text for a saved wrap. */
export function shareMeta(data: ChessWrapData) {
  const s = summaryModel(data)
  const name = data.player.username
  const persona = personalityOf(data).name
  const statLine = s.stats.map((x) => `${x.value} ${x.label.toLowerCase()}`).join(" · ")
  return {
    title: `${name}'s Chess Wrap ${s.year}`,
    description: `${persona}. ${statLine}. ${s.platformLabel} year in review, made with Hamduk Chess Wrap.`,
  }
}
