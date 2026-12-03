import { ImageResponse } from "next/og"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

export const OG_SIZE = { width: 1200, height: 630 }

export interface OgCard {
  kicker: string
  title: string
  subtitle?: string
  stats: { label: string; value: string }[]
}

const fit = (text: string, max: number, min: number, chars: number) => Math.max(min, Math.min(max, Math.floor((max * chars) / Math.max(chars, text.length))))

// The site's fonts, as static .woff (the renderer can't read woff2). SIL OFL, see assets/fonts.
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 700 | 800; style: "normal" }[]> | null = null
function loadFonts() {
  const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file))
  fonts ??= Promise.all([
    font("anybody-latin-800-normal.woff").then((data) => ({ name: "Anybody", data, weight: 800 as const, style: "normal" as const })),
    font("atkinson-hyperlegible-next-latin-400-normal.woff").then((data) => ({ name: "Atkinson", data, weight: 400 as const, style: "normal" as const })),
    font("atkinson-hyperlegible-next-latin-700-normal.woff").then((data) => ({ name: "Atkinson", data, weight: 700 as const, style: "normal" as const })),
  ])
  return fonts
}

/** Link-preview card (WhatsApp, X, Facebook): Lagos-yellow, the player's name and four numbers. */
export async function renderOgCard(card: OgCard) {
  const titleSize = fit(card.title, 112, 56, 12)
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#FFC20E", color: "#111111", padding: "56px 64px", fontFamily: "Atkinson" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 30, fontWeight: 700 }}>
          <span>{card.kicker}</span>
          <span style={{ display: "flex", background: "#111111", color: "#FFC20E", borderRadius: 999, padding: "8px 22px", fontSize: 26 }}>wrap.chess.hamduk.com.ng</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontFamily: "Anybody", fontSize: titleSize, fontWeight: 800, lineHeight: 1 }}>{card.title}</div>
          {card.subtitle ? <div style={{ display: "flex", fontSize: 36, fontWeight: 700, marginTop: 18 }}>{card.subtitle}</div> : null}
        </div>
        <div style={{ display: "flex", gap: 20 }}>
          {card.stats.slice(0, 4).map((s) => (
            <div key={s.label} style={{ display: "flex", flexDirection: "column", flex: 1, background: "#111111", color: "#FFFDF5", borderRadius: 24, padding: "22px 26px" }}>
              <span style={{ fontFamily: "Anybody", fontSize: 52, fontWeight: 800, lineHeight: 1 }}>{s.value}</span>
              <span style={{ fontSize: 24, marginTop: 10, color: "#FFC20E" }}>{s.label}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: await loadFonts() },
  )
}
