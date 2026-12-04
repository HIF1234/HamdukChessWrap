import { track as vercelTrack } from "@vercel/analytics"

/** Custom events from plan §5. Values are kept low-cardinality: no usernames. */
type Events = {
  wrap_generated: { platform: string }
  wrap_card_viewed: { card: string; demo: boolean }
  summary_downloaded: { demo: boolean }
  wrap_shared: { method: "web-share-image" | "web-share-link" | "copy-link" | "video" | "video-download"; demo: boolean }
  video_failed: { reason: string }
  review_opened: { demo: boolean }
  hamduk_cta_clicked: { placement: string }
  no_games_shown: { platform: string }
  wrap_card_answered: { card: string; demo: boolean }
}

export function track<E extends keyof Events>(event: E, props: Events[E]) {
  try {
    vercelTrack(event, props)
  } catch {
    // Analytics must never break the wrap.
  }
}

/** Placement of a link into the play app, read from its utm_content tag. */
export function hamdukPlacement(href: string): string | null {
  try {
    const url = new URL(href)
    if (!url.hostname.endsWith("chess.hamduk.com.ng")) return null
    return url.searchParams.get("utm_content")
  } catch {
    return null
  }
}
