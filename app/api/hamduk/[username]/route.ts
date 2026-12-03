import { HAMDUK_PLAY_BASE, normalizeHamdukUsername, type HamdukProfileResponse } from "@/lib/platforms/hamduk"

/**
 * Proxy for the Hamduk Chess public profile (plan §4.2). The play platform's
 * /api/app/v1/* has no CORS headers, so the browser can't call it directly.
 *
 * Every user's request leaves from Vercel's IPs and the platform allows 120
 * anonymous requests a minute per IP, so responses are cached for 10 minutes.
 */
const API_BASE = process.env.HAMDUK_API_BASE || HAMDUK_PLAY_BASE
const CACHE_SECONDS = 600

function json(body: unknown, status: number, cache = false) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": cache ? `public, s-maxage=${CACHE_SECONDS}, stale-while-revalidate=60` : "no-store",
    },
  })
}

export async function GET(_request: Request, { params }: { params: Promise<{ username: string }> }) {
  const user = normalizeHamdukUsername(decodeURIComponent((await params).username))
  if (!user) return json({ error: "not-found" }, 404)

  let upstream: Response
  try {
    upstream = await fetch(`${API_BASE}/api/app/v1/profile/${user}`, {
      headers: { Accept: "application/json" },
      next: { revalidate: CACHE_SECONDS },
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    return json({ error: "unavailable" }, 502)
  }
  if (upstream.status === 429) return json({ error: "rate-limited" }, 429)
  if (!upstream.ok) return json({ error: "unavailable" }, 502)

  let body: HamdukProfileResponse
  try {
    body = await upstream.json()
  } catch {
    return json({ error: "unavailable" }, 502)
  }
  // The platform answers an unknown username with 200 + profile: null.
  if (!body?.profile) return json({ error: "not-found" }, 404)

  // Pass through only what the wrap uses.
  const { profile, rank, games } = body
  return json({ profile, rank: rank ?? null, games: Array.isArray(games) ? games : [] }, 200, true)
}
