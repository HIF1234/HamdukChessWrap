import { toast } from "sonner"
import type { ChessWrapData } from "./types"
import { WRAP_YEAR } from "./constants"
import { isSharingEnabled } from "./wrap-store"

export function shareUrlFor(shareId: string): string {
  return `${window.location.origin}/?id=${shareId}`
}

/** Web Share where the device supports it, otherwise copy the link. */
export async function shareWrap(data: ChessWrapData, shareId: string | null): Promise<void> {
  if (!isSharingEnabled()) {
    toast.error("Sharing isn't available here yet.")
    return
  }
  if (!shareId) {
    toast("Your share link is still being saved. Try again in a few seconds.")
    return
  }

  const url = shareUrlFor(shareId)
  const text = `I played ${data.player.totalGames.toLocaleString()} games in ${WRAP_YEAR} with a ${data.player.winRate}% win rate. Here's my Chess Wrap.`

  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title: `${data.player.username}'s Chess Wrap ${WRAP_YEAR}`, text, url })
      return
    } catch (error) {
      if ((error as DOMException)?.name === "AbortError") return // user closed the sheet
    }
  }

  try {
    await navigator.clipboard.writeText(url)
    toast.success("Link copied", { description: "Paste it anywhere to share your wrap." })
  } catch {
    toast(url, { description: "Copy this link to share your wrap." })
  }
}
