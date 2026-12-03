import { OG_SIZE, renderOgCard } from "@/lib/og-card"
import { WRAP_YEAR } from "@/lib/constants"

export const size = OG_SIZE
export const contentType = "image/png"
export const alt = "Hamduk Chess Wrap: your year in chess"

export default async function Image() {
  return renderOgCard({
    kicker: `Hamduk Chess Wrap ${WRAP_YEAR}`,
    title: "Your year in chess",
    subtitle: "Chess.com · Lichess · Hamduk Chess",
    stats: [
      { value: "Free", label: "no sign-up" },
      { value: "1 min", label: "to make yours" },
      { value: "15", label: "story cards" },
      { value: "12", label: "review chapters" },
    ],
  })
}
