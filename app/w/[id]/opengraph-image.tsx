import { loadSavedWrap } from "@/lib/wrap-server"
import { summaryModel } from "@/lib/cards"
import { personalityOf } from "@/lib/personality"
import { OG_SIZE, renderOgCard } from "@/lib/og-card"

export const size = OG_SIZE
export const contentType = "image/png"
export const alt = "Chess Wrap summary card"

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const wrap = await loadSavedWrap((await params).id)
  if (!wrap) {
    return renderOgCard({ kicker: "Hamduk Chess Wrap", title: "Your year in chess", stats: [] })
  }
  const s = summaryModel(wrap.data)
  return renderOgCard({
    kicker: `Chess Wrap ${s.year} · ${s.platformLabel}`,
    title: s.username,
    subtitle: personalityOf(wrap.data).name,
    stats: s.stats,
  })
}
