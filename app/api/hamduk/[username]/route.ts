import {
  HAMDUK_PLAY_BASE,
  isHamdukWrapPage,
  normalizeHamdukUsername,
  type HamdukProfileResponse,
} from "@/lib/platforms/hamduk"

/**
 * Proxy for the Hamduk Chess public API: the profile (starter wrap, plan §4.2)
 * or, with ?full=1, the year's games (full wrap, plan §4.3). The play platform's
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

const CURSOR_RE = /^[A-Za-z0-9_-]{1,200}$/

/** Full wrap page. 501 = the platform doesn't serve full wraps (yet): the browser falls back to the starter wrap. */
async function fullWrap(user: string, url: URL) {
  const year = url.searchParams.get("year") ?? ""
  const cursor = url.searchParams.get("cursor")
  if (!/^\d{4}$/.test(year) || (cursor && !CURSOR_RE.test(cursor))) return json({ error: "bad-request" }, 400)
  const qs = new URLSearchParams({ year })
  if (cursor) qs.set("cursor", cursor)

  let upstream: Response
  try {
    upstream = await fetch(`${API_BASE}/api/app/v1/wrap/${user}?${qs}`, {
      headers: { Accept: "application/json" },
      next: { revalidate: CACHE_SECONDS },
      signal: AbortSignal.timeout(20_000),
    })
  } catch {
    return json({ error: "full-unavailable" }, 501)
  }
  if (upstream.status === 429) return json({ error: "rate-limited" }, 429)
  const body: unknown = upstream.ok ? await upstream.json().catch(() => null) : null
  // A missing route answers with the site's HTML 404: anything that isn't a wrap page means "not available".
  if (!isHamdukWrapPage(body)) return json({ error: "full-unavailable" }, 501)
  if (!body.profile) return json({ error: "not-found" }, 404)
  return json(body, 200, true)
}

export async function GET(request: Request, { params }: { params: Promise<{ username: string }> }) {
  const user = normalizeHamdukUsername(decodeURIComponent((await params).username))
  if (!user) return json({ error: "not-found" }, 404)
  const url = new URL(request.url)
  if (url.searchParams.get("full") === "1") return fullWrap(user, url)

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
