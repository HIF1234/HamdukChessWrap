import { NARRATION_MODEL, NarrationDigest } from "@/lib/narration"
import { narrate } from "@/lib/narrate-server"

/**
 * POST /api/narrate: season stats in, a short coach's note out (plan §7.5).
 * Through Vercel AI Gateway (OIDC on Vercel, no key in the repo).
 */
const MAX_BODY_BYTES = 8_000

// Best-effort per-IP limit. Instances are reused under Fluid Compute, so this
// catches loops and scripts; the strict input and small output cap the rest.
const WINDOW_MS = 60_000
const PER_WINDOW = 8
const hits = new Map<string, number[]>()
function limited(ip: string, now = Date.now()) {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS)
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 5_000) hits.clear()
  return recent.length > PER_WINDOW
}

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } })

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"
  if (limited(ip)) return reply({ error: "rate-limited" }, 429)

  const text = await request.text()
  if (text.length > MAX_BODY_BYTES) return reply({ error: "bad-request" }, 400)
  let digest: NarrationDigest
  try {
    digest = NarrationDigest.parse(JSON.parse(text))
  } catch {
    return reply({ error: "bad-request" }, 400)
  }

  try {
    const output = await narrate(digest)
    return reply({ note: { ...output, mode: digest.mode, language: digest.language, model: NARRATION_MODEL } })
  } catch (error) {
    console.error("[narrate]", error instanceof Error ? error.message : error)
    return reply({ error: "unavailable" }, 503)
  }
}
