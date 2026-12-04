import type { ChessWrapData, CoachLanguage } from "./types"
import { narrationDigest } from "./narration"

/** Browser side: ask /api/narrate for the coach's note. Null on any failure; the wrap carries on without it. */
export async function fetchCoachNote(
  data: ChessWrapData,
  { mode, language = "english" }: { mode: "coach" | "roast"; language?: CoachLanguage },
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 15_000,
): Promise<ChessWrapData["coachNote"] | null> {
  const digest = narrationDigest(data, mode, language)
  if (!digest) return null
  try {
    const res = await fetchImpl("/api/narrate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(digest),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) return null
    const body = (await res.json()) as { note?: ChessWrapData["coachNote"] }
    const note = body.note
    if (!note || typeof note.headline !== "string" || !Array.isArray(note.lines) || note.lines.length === 0) return null
    return note
  } catch {
    return null
  }
}
