import type { Card } from "./cards"
import { BODY, DISPLAY, ensureFonts, fitText, loadLogo, setFont, type Ctx } from "./summary-image"

/**
 * A short vertical video of the wrap for WhatsApp, Instagram and TikTok status:
 * a few headline scenes and a "make yours" ending. Drawn with Canvas 2D and
 * encoded to H.264 MP4 on the phone (WebCodecs), so nothing is uploaded.
 */

const W = 720
const H = 1280
const FPS = 30
const SCENE_S = 2.4
const END_S = 3.2

interface Scene {
  bg: string
  fg: string
  accent: string
  kicker: string
  big: string
  line?: string
  logo?: boolean
  /** The ending: the link drawn big in a black pill */
  url?: boolean
}

const fmt = (n: number) => Math.round(n).toLocaleString("en-US")

/** The scenes, from the cards the player just watched. */
export function videoScenes(cards: Card[], username: string, year: number): Scene[] {
  const pcm = cards[0]?.pidgin
  const find = <T extends Card["id"]>(id: T) => cards.find((c) => c.id === id) as Extract<Card, { id: T }> | undefined
  const scenes: Scene[] = []
  const intro = find("intro")
  if (intro) scenes.push({ ...intro.theme, kicker: `Hamduk Chess Wrap ${year}`, big: username, line: pcm ? "My year for board" : "My year on the board", logo: true })
  const games = find("games")
  if (games) scenes.push({ ...games.theme, kicker: pcm ? "Games wey I play" : "Games played", big: fmt(games.games), line: games.detail })
  const opening = find("top-opening")
  if (opening) scenes.push({ ...opening.theme, kicker: "My number one opening", big: opening.name, line: `${fmt(opening.games)} games` })
  const rating = find("rating")
  if (rating) scenes.push({ ...rating.theme, kicker: "Rating", big: `${fmt(rating.start)}\u00a0→\u00a0${fmt(rating.end)}`, line: `Peak ${fmt(rating.peak)}` }) // no-break spaces: one line, shrunk to fit
  const persona = find("personality")
  if (persona) scenes.push({ ...persona.theme, kicker: "My chess personality", big: persona.name, line: persona.tagline })
  scenes.push({
    bg: "#FFC20E",
    fg: "#000000",
    accent: "#000000",
    kicker: pcm ? "Na your turn" : "Your turn",
    big: "Make your own wrap",
    line: pcm ? "Free for Chess.com, Lichess and Hamduk Chess players. E no pass one minute." : "Free for Chess.com, Lichess and Hamduk Chess players. Takes a minute.",
    url: true,
    logo: true,
  })
  return scenes
}

const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3)

function wrapLines(ctx: Ctx, text: string, maxWidth: number): string[] {
  const words = text.split(" ")
  const lines: string[] = []
  let line = ""
  for (const w of words) {
    const next = line ? `${line} ${w}` : w
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line)
      line = w
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}

function drawScene(ctx: Ctx, s: Scene, t: number, sceneIndex: number, total: number, logo: HTMLImageElement | null) {
  const M = 64
  ctx.globalAlpha = 1
  ctx.fillStyle = s.bg
  ctx.fillRect(0, 0, W, H)

  // Slow rings in the corner (the adire motif)
  ctx.save()
  ctx.translate(W - 40, H - 260)
  ctx.rotate(t * 0.25)
  ctx.strokeStyle = s.accent
  ctx.globalAlpha = 0.35
  for (let i = 0; i < 6; i++) {
    ctx.lineWidth = i % 2 ? 3 : 8
    ctx.setLineDash(i % 2 ? [4, 14] : [])
    ctx.beginPath()
    ctx.arc(0, 0, 60 + i * 34, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
  ctx.setLineDash([])

  // Story progress bars
  ctx.globalAlpha = 1
  const gap = 8
  const barW = (W - 2 * 32 - gap * (total - 1)) / total
  for (let i = 0; i < total; i++) {
    ctx.fillStyle = s.fg
    ctx.globalAlpha = i <= sceneIndex ? 0.9 : 0.3
    ctx.fillRect(32 + i * (barW + gap), 28, barW, 6)
  }

  const a = ease(t / 0.45)
  const lift = (1 - a) * 60
  ctx.globalAlpha = a
  ctx.fillStyle = s.fg

  let y = 330
  if (s.logo && logo) {
    ctx.drawImage(logo, M, 120 + lift, 110, 110)
  }
  ctx.fillStyle = s.accent === s.fg ? s.fg : s.accent
  setFont(ctx, 700, 38, BODY)
  ctx.fillText(s.kicker.toUpperCase(), M, y + lift)
  y += 40

  // Big text: one line if it fits at a good size, otherwise wrap to two or three lines
  ctx.fillStyle = s.fg
  let size = 150
  setFont(ctx, 800, size, DISPLAY, "expanded")
  let lines = wrapLines(ctx, s.big, W - 2 * M)
  while ((lines.length > 3 || lines.some((l) => ctx.measureText(l).width > W - 2 * M)) && size > 44) {
    size -= 6
    setFont(ctx, 800, size, DISPLAY, "expanded")
    lines = wrapLines(ctx, s.big, W - 2 * M)
  }
  const a2 = ease((t - 0.15) / 0.45)
  ctx.globalAlpha = a2
  for (const l of lines) {
    y += size * 1.02
    fitText(ctx, l, M, y + (1 - a2) * 50, W - 2 * M, 800, size, DISPLAY, "expanded", 40)
  }

  if (s.line) {
    const a3 = ease((t - 0.4) / 0.45)
    ctx.globalAlpha = a3
    setFont(ctx, 700, 42, BODY)
    y += 50
    for (const l of wrapLines(ctx, s.line, W - 2 * M).slice(0, 4)) {
      y += 56
      ctx.fillText(l, M, y + (1 - a3) * 30)
    }
  }

  if (s.url) {
    const a4 = ease((t - 0.7) / 0.45)
    ctx.globalAlpha = a4
    ctx.fillStyle = "#000000"
    ctx.beginPath()
    ctx.roundRect(M - 8, H - 330, W - 2 * M + 16, 120, 60)
    ctx.fill()
    ctx.fillStyle = "#FFC20E"
    ctx.textAlign = "center"
    fitText(ctx, "wrap.chess.hamduk.com.ng", W / 2, H - 252, W - 2 * M - 60, 800, 44, DISPLAY, "expanded", 26)
    ctx.textAlign = "left"
  }

  // Footer on every scene except the last, which is all about the link
  if (sceneIndex < total - 1) {
    ctx.globalAlpha = 0.85
    setFont(ctx, 700, 30, BODY)
    ctx.fillText("wrap.chess.hamduk.com.ng", M, H - 60)
  }
  ctx.globalAlpha = 1
}

const CODECS = ["avc1.4d0028", "avc1.640028", "avc1.42002a", "avc1.42001f"]

async function pickCodec(): Promise<string | null> {
  if (typeof VideoEncoder === "undefined") return null
  for (const codec of CODECS) {
    try {
      const { supported } = await VideoEncoder.isConfigSupported({ codec, width: W, height: H, bitrate: 3_000_000, framerate: FPS })
      if (supported) return codec
    } catch {
      // try the next one
    }
  }
  return null
}

/** True when this browser can make the MP4 (Chrome/Android, Safari 16.4+, recent Firefox). */
export async function canMakeVideo(): Promise<boolean> {
  return (await pickCodec()) !== null
}

export async function renderWrapVideo(scenes: Scene[], fileName: string, onProgress?: (p: number) => void): Promise<File> {
  const codec = await pickCodec()
  if (!codec) throw new Error("Video isn't supported in this browser")
  const [{ Muxer, ArrayBufferTarget }] = await Promise.all([import("mp4-muxer"), ensureFonts()])
  const logo = await loadLogo()

  const canvas = document.createElement("canvas")
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext("2d") as Ctx
  ctx.textBaseline = "alphabetic"

  const target = new ArrayBufferTarget()
  const muxer = new Muxer({ target, video: { codec: "avc", width: W, height: H, frameRate: FPS }, fastStart: "in-memory" })
  let failure: unknown = null
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => (failure = e),
  })
  encoder.configure({ codec, width: W, height: H, bitrate: 3_000_000, framerate: FPS })

  const durations = scenes.map((_, i) => (i === scenes.length - 1 ? END_S : SCENE_S))
  const totalFrames = Math.round(durations.reduce((a, b) => a + b, 0) * FPS)
  let frame = 0
  for (let s = 0; s < scenes.length; s++) {
    const frames = Math.round(durations[s] * FPS)
    for (let f = 0; f < frames; f++, frame++) {
      if (failure) throw failure
      drawScene(ctx, scenes[s], f / FPS, s, scenes.length, logo)
      const vf = new VideoFrame(canvas, { timestamp: Math.round((frame * 1e6) / FPS), duration: Math.round(1e6 / FPS) })
      encoder.encode(vf, { keyFrame: frame % (FPS * 2) === 0 })
      vf.close()
      // Don't let the encoder queue grow on slow phones
      while (encoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 5))
      if (frame % 10 === 0) {
        onProgress?.(frame / totalFrames)
        await new Promise((r) => setTimeout(r, 0)) // keep the page responsive
      }
    }
  }
  await encoder.flush()
  encoder.close()
  if (failure) throw failure
  muxer.finalize()
  onProgress?.(1)
  return new File([target.buffer], fileName, { type: "video/mp4" })
}
