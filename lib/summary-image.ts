import type { SummaryModel } from "./cards"

/**
 * Draws the summary card as a 1080×1920 PNG with Canvas 2D.
 *
 * Why canvas and not html-to-image or next/og: html-to-image goes through SVG
 * <foreignObject>, which drops web fonts on iOS Safari; next/og (Satori) can't
 * use our variable fonts and needs the wrap saved first. Canvas uses the fonts
 * already loaded on the page, works offline, and is instant on every browser.
 */

const W = 1080
const H = 1920
const BG = "#FFC20E" // Danfo yellow
const FG = "#000000"
export const DISPLAY = '"Anybody Variable", "Arial Black", sans-serif'
export const BODY = '"Atkinson Hyperlegible Next Variable", Arial, sans-serif'

export type Ctx = CanvasRenderingContext2D & { fontStretch?: string }

/** The Hamduk Chess logo, for the image and the video. Null if it can't load. */
export function loadLogo(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = "/hamduk-logo.png"
  })
}

export function setFont(ctx: Ctx, weight: number, size: number, family: string, stretch = "normal") {
  ctx.font = `${weight} ${size}px ${family}`
  if ("fontStretch" in ctx) ctx.fontStretch = stretch
}

/** Shrinks text until it fits maxWidth (never below minSize), then draws it. */
export function fitText(ctx: Ctx, text: string, x: number, y: number, maxWidth: number, weight: number, size: number, family: string, stretch?: string, minSize = 28) {
  let s = size
  setFont(ctx, weight, s, family, stretch)
  while (ctx.measureText(text).width > maxWidth && s > minSize) {
    s -= 2
    setFont(ctx, weight, s, family, stretch)
  }
  let t = text
  while (ctx.measureText(t).width > maxWidth && t.length > 1) t = t.slice(0, -2) + "…"
  ctx.fillText(t, x, y)
  return s
}

export async function ensureFonts() {
  if (typeof document === "undefined" || !document.fonts) return
  await Promise.all([
    document.fonts.load(`800 120px ${DISPLAY}`),
    document.fonts.load(`700 40px ${BODY}`),
    document.fonts.load(`400 40px ${BODY}`),
  ]).catch(() => {})
}

export async function renderSummaryPng(model: SummaryModel): Promise<Blob> {
  await ensureFonts()
  const canvas = document.createElement("canvas")
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext("2d") as Ctx
  ctx.fillStyle = BG
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = FG
  ctx.textBaseline = "alphabetic"
  const M = 90
  const inner = W - 2 * M

  // Header
  setFont(ctx, 700, 40, BODY)
  ctx.fillText(`Hamduk Chess Wrap ${model.year}`, M, 150)
  setFont(ctx, 400, 36, BODY)
  ctx.textAlign = "right"
  ctx.fillText(model.platformLabel, W - M, 150)
  ctx.textAlign = "left"

  // Name + personality
  fitText(ctx, model.username, M, 330, inner, 800, 140, DISPLAY, "expanded", 60)
  fitText(ctx, model.personality, M, 410, inner, 700, 52, BODY, undefined, 30)

  // Divider
  ctx.fillRect(M, 470, inner, 6)

  // 2×2 stats, all at one size (the largest that fits the longest value)
  const colW = inner / 2
  const stats = model.stats.slice(0, 4)
  let statSize = 150
  setFont(ctx, 800, statSize, DISPLAY, "expanded")
  while (statSize > 60 && stats.some((s) => ctx.measureText(s.value).width > colW - 30)) {
    statSize -= 4
    setFont(ctx, 800, statSize, DISPLAY, "expanded")
  }
  stats.forEach((s, i) => {
    const x = M + (i % 2) * colW
    const y = 640 + Math.floor(i / 2) * 250
    fitText(ctx, s.value, x, y, colW - 30, 800, statSize, DISPLAY, "expanded", 60)
    setFont(ctx, 400, 40, BODY)
    ctx.fillText(s.label, x, y + 64)
  })

  ctx.fillRect(M, 1040, inner, 6)

  // Two ranked lists, side by side
  const lists: [string, string[]][] = [[model.listTitle, model.list]]
  if (model.secondTitle && model.second.length) lists.push([model.secondTitle, model.second])
  lists.forEach(([title, items], col) => {
    const x = M + col * colW
    const w = (lists.length === 2 ? colW : inner) - 30
    setFont(ctx, 700, 42, BODY)
    ctx.fillText(title, x, 1150)
    items.slice(0, 5).forEach((item, i) => {
      const y = 1250 + i * 86
      setFont(ctx, 800, 44, DISPLAY)
      ctx.fillText(String(i + 1), x, y)
      fitText(ctx, item, x + 60, y, w - 60, 400, 42, BODY, undefined, 26)
    })
  })

  // Footer: logo + "make yours"
  const logo = await loadLogo()
  const textX = logo ? M + 150 : M
  if (logo) ctx.drawImage(logo, M, H - 230, 120, 120)
  setFont(ctx, 700, 38, BODY)
  ctx.fillText(model.isDemo ? "Sample wrap: not a real player" : "Make yours, free, at", textX, H - 180)
  fitText(ctx, "wrap.chess.hamduk.com.ng", textX, H - 120, W - M - textX, 800, 48, DISPLAY, "expanded", 30)

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't create the image"))), "image/png"),
  )
}

export function summaryFileName(model: SummaryModel): string {
  const safe = model.username.replace(/[^a-z0-9_-]+/gi, "-").toLowerCase()
  return `chess-wrap-${model.year}-${safe}.png`
}

/** Saves the PNG: a download on Android/desktop, the image preview on iOS. */
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
