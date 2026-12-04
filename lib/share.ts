import { toast } from "sonner"
import type { ChessWrapData } from "./types"
import { WRAP_YEAR } from "./constants"
import { isSharingEnabled } from "./wrap-store"

export function shareUrlFor(shareId: string): string {
  return `${window.location.origin}/w/${shareId}`
}

/** The link to share: the saved wrap, the public demo, or nothing yet. */
export function shareLinkOf(data: ChessWrapData, shareId: string | null): string | null {
  if (data.isDemo) return `${window.location.origin}/w/demo`
  if (shareId) return shareUrlFor(shareId)
  return null
}

export function shareText(data: ChessWrapData): string {
  if (data.isDemo) return `See what a Chess Wrap ${WRAP_YEAR} looks like.`
  return `I played ${data.player.totalGames.toLocaleString("en-US")} games in ${WRAP_YEAR} with a ${Math.round(data.player.winRate)}% win rate. Here's my Chess Wrap.`
}

/**
 * Web Share where the device supports it (with the summary image when it can
 * share files), otherwise copy the link.
 */
export type ShareMethod = "web-share-image" | "web-share-link" | "copy-link"

/** Returns how the wrap was shared, or null if it wasn't (cancelled, or no link yet). */
export async function shareWrap(data: ChessWrapData, shareId: string | null, image?: File): Promise<ShareMethod | null> {
  const url = shareLinkOf(data, shareId)
  if (!url && !image) {
    toast(
      isSharingEnabled()
        ? "Your share link is still being saved. Try again in a few seconds."
        : "Sharing links aren't available here yet. Download your card instead.",
    )
    return null
  }

  const text = url ? `${shareText(data)} ${url}` : shareText(data)
  if (typeof navigator.share === "function") {
    try {
      if (image && navigator.canShare?.({ files: [image] })) {
        // Some Android apps drop `url` when files are attached, so the link travels in the text.
        await navigator.share({ files: [image], text, title: `Chess Wrap ${WRAP_YEAR}` })
        return "web-share-image"
      }
      if (url) {
        await navigator.share({ title: `${data.player.username}'s Chess Wrap ${WRAP_YEAR}`, text: shareText(data), url })
        return "web-share-link"
      }
    } catch (error) {
      if ((error as DOMException)?.name === "AbortError") return null // user closed the sheet
    }
  }

  if (!url) {
    toast("Your share link is still being saved. Download your card in the meantime.")
    return null
  }
  try {
    await navigator.clipboard.writeText(url)
    toast.success("Link copied", { description: "Paste it anywhere to share your wrap." })
    return "copy-link"
  } catch {
    toast(url, { description: "Copy this link to share your wrap." })
    return null
  }
}
