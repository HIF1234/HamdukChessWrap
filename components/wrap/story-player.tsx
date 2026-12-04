"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Music, Pause, Play, VolumeX, X } from "lucide-react"
import { isMusicPlaying, musicPreferred, setMusicPreferred, startMusic, stopMusic } from "@/lib/music"
import { toast } from "sonner"
import type { ChessWrapData } from "@/lib/types"
import { buildCards, summaryModel } from "@/lib/cards"
import { renderSummaryPng, summaryFileName, downloadBlob } from "@/lib/summary-image"
import { shareLinkOf, shareText, shareWrap } from "@/lib/share"
import { track, hamdukPlacement } from "@/lib/analytics"
import { CardView, isInteractive, type CardActions } from "./card-views"

const CARD_MS = 6500
const REDUCED_MOTION_CARD_MS = 12000 // plan §6: slower auto-advance with reduced motion
const HOLD_MS = 220
const SWIPE_PX = 50

export type ShareState = "saving" | "ready" | "unavailable"

interface StoryPlayerProps {
  data: ChessWrapData
  shareId: string | null
  /** "friend": someone else's wrap from a shared link */
  audience?: "owner" | "friend"
  shareState: ShareState
  onClose: () => void
  onOpenReview: () => void
}

/**
 * The Wrap (plan §3.1). Auto-advances, tap right/left, hold to pause, swipe,
 * keyboard ← → space and Escape. Full screen on phones; a phone-sized frame on
 * a colour field on desktop.
 */
export function StoryPlayer({ data, shareId, shareState, onClose, onOpenReview, audience = "owner" }: StoryPlayerProps) {
  const cards = useMemo(() => buildCards(data, undefined, { friend: audience === "friend" }), [data, audience])
  const reduce = useReducedMotion()
  const duration = reduce ? REDUCED_MOTION_CARD_MS : CARD_MS

  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [held, setHeld] = useState(false)
  const [progress, setProgress] = useState(0)
  const [downloading, setDownloading] = useState(false)
  const pngRef = useRef<File | null>(null)
  const videoRef = useRef<File | null>(null)
  const [video, setVideo] = useState<number | "ready" | null>(null)
  const [canVideo, setCanVideo] = useState(false)

  const card = cards[Math.min(index, cards.length - 1)]

  // Background music: on unless the player turned it off. Browsers only allow it after a tap,
  // so on a shared link it starts when they tap the music button.
  const [music, setMusic] = useState(false)
  useEffect(() => {
    let live = true
    if (musicPreferred()) void startMusic().then((ok) => live && setMusic(ok))
    return () => {
      live = false
      stopMusic()
    }
  }, [])
  const toggleMusic = async () => {
    if (isMusicPlaying()) {
      stopMusic()
      setMusicPreferred(false)
      setMusic(false)
    } else {
      setMusicPreferred(true)
      setMusic(await startMusic())
    }
  }

  // Cards can be added while someone is watching (the coach's note, Stockfish results):
  // stay on the card they're on rather than on its old position.
  const shownId = useRef(card.id)
  useEffect(() => {
    const at = cards.findIndex((c) => c.id === shownId.current)
    if (at >= 0 && at !== index) setIndex(at)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards])
  useEffect(() => {
    shownId.current = card.id
  }, [card.id])
  const isLast = index >= cards.length - 1
  // Questions and board puzzles wait for an answer; then the story carries on from the start
  // of that card's timer, so there's time to read the reveal.
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const waiting = isInteractive(card) && answers[card.id] === undefined
  // The summary and the outro have buttons to use: don't move on underneath the reader.
  const autoAdvance = !isLast && card.id !== "summary" && !waiting
  const running = !paused && !held && autoAdvance

  const go = useCallback(
    (delta: number) => {
      setIndex((i) => Math.max(0, Math.min(cards.length - 1, i + delta)))
      setProgress(0)
    },
    [cards.length],
  )

  // Timer: rAF so the bar is smooth; pauses with the tab hidden.
  useEffect(() => {
    if (!running) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = document.hidden ? 0 : now - last
      last = now
      setProgress((p) => {
        const next = p + dt / duration
        if (next >= 1) {
          queueMicrotask(() => go(1))
          return 1
        }
        return next
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [running, duration, go, index])

  const demo = Boolean(data.isDemo)
  useEffect(() => {
    track("wrap_card_viewed", { card: card.id, demo })
  }, [card.id, demo])

  // Keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest("input, textarea, select")) return
      if (e.key === "ArrowRight") go(1)
      else if (e.key === "ArrowLeft") go(-1)
      else if (e.key === " " && !el.closest("button, a")) {
        e.preventDefault()
        setPaused((p) => !p)
      } else if (e.key === "Escape") onClose()
      else return
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [go, onClose])

  // Pointer: tap zones, hold to pause, horizontal swipe
  const pointer = useRef<{ x: number; y: number; timer: number; held: boolean } | null>(null)
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("[data-interactive], button, a")) return
    const state = { x: e.clientX, y: e.clientY, held: false, timer: 0 }
    state.timer = window.setTimeout(() => {
      state.held = true
      setHeld(true)
    }, HOLD_MS)
    pointer.current = state
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const p = pointer.current
    pointer.current = null
    if (!p) return
    clearTimeout(p.timer)
    setHeld(false)
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      go(dx < 0 ? 1 : -1)
      return
    }
    if (p.held || Math.abs(dy) > SWIPE_PX) return
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    go(e.clientX - rect.left < rect.width * 0.3 ? -1 : 1)
  }
  const onPointerCancel = () => {
    if (pointer.current) clearTimeout(pointer.current.timer)
    pointer.current = null
    setHeld(false)
  }

  const summaryFile = useCallback(async () => {
    if (pngRef.current) return pngRef.current
    const model = summaryModel(data)
    const blob = await renderSummaryPng(model)
    pngRef.current = new File([blob], summaryFileName(model), { type: "image/png" })
    return pngRef.current
  }, [data])

  useEffect(() => {
    pngRef.current = null
    videoRef.current = null
    setVideo(null)
  }, [data])

  // Only check (and load) the video maker once the player reaches the summary.
  const atSummary = card.id === "summary"
  useEffect(() => {
    if (!atSummary || canVideo) return
    import("@/lib/share-video").then((m) => m.canMakeVideo()).then(setCanVideo, () => {})
  }, [atSummary, canVideo])

  const shareVideo = async () => {
    try {
      if (!videoRef.current) {
        setVideo(0)
        const { renderWrapVideo, videoScenes } = await import("@/lib/share-video")
        const name = `chess-wrap-${data.year}-${data.player.username.replace(/[^a-z0-9_-]+/gi, "-").toLowerCase()}.mp4`
        videoRef.current = await renderWrapVideo(videoScenes(cards, data.player.username, data.year), name, (p) => setVideo(p))
      }
      const file = videoRef.current
      const url = shareLinkOf(data, shareId)
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text: url ? `${shareText(data)} ${url}` : shareText(data) })
          track("wrap_shared", { method: "video", demo })
          setVideo(null)
        } catch (error) {
          const name = (error as DOMException)?.name
          // The phone only allows sharing right after a tap: making the video took too long, so ask for one more tap.
          if (name === "NotAllowedError") setVideo("ready")
          else setVideo(name === "AbortError" ? "ready" : null)
        }
        return
      }
      downloadBlob(file, file.name)
      toast("Video saved. Post it to your status from your gallery.")
      track("wrap_shared", { method: "video-download", demo })
      setVideo(null)
    } catch (error) {
      console.error(error)
      track("video_failed", { reason: String((error as Error)?.message ?? error).slice(0, 80) })
      toast.error("Couldn't make the video on this phone. Save the image instead.")
      setVideo(null)
    }
  }

  const actions: CardActions = {
    canVideo,
    video,
    onShareVideo: shareVideo,
    answers,
    onAnswer: (cardId, answer) => {
      setAnswers((a) => (a[cardId] === undefined ? { ...a, [cardId]: answer } : a))
      setProgress(0)
      track("wrap_card_answered", { card: cardId, demo })
    },
    shareLabel: shareState === "saving" && !data.isDemo ? "Saving link…" : "Share",
    downloading,
    onDownload: async () => {
      setDownloading(true)
      try {
        const file = await summaryFile()
        downloadBlob(file, file.name)
        track("summary_downloaded", { demo })
      } catch (error) {
        console.error(error)
        toast.error("Couldn't make the image. Try a screenshot instead.")
      } finally {
        setDownloading(false)
      }
    },
    onShare: async () => {
      const file = await summaryFile().catch(() => undefined)
      const method = await shareWrap(data, shareId, file)
      if (method) track("wrap_shared", { method, demo })
    },
    onReplay: () => {
      setIndex(0)
      setProgress(0)
      setPaused(false)
    },
    onReview: onOpenReview,
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden transition-colors duration-500"
      style={{ background: card.theme.bg }}
    >
      {/* Colour field behind the frame on desktop */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden bg-black/45 backdrop-blur-3xl md:block" />

      <section
        aria-roledescription="story"
        aria-label={`${data.player.username}'s Chess Wrap`}
        className="relative h-[100dvh] w-full select-none [container-type:size] overflow-hidden md:h-[min(92dvh,932px)] md:w-auto md:aspect-[9/16] md:max-w-[430px] md:rounded-[28px] md:shadow-2xl"
        style={{ touchAction: "pan-y" }}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerLeave={onPointerCancel}
        onContextMenu={(e) => e.preventDefault()}
        onClickCapture={(e) => {
          const link = (e.target as HTMLElement).closest("a")
          const placement = link && hamdukPlacement(link.href)
          if (placement) track("hamduk_cta_clicked", { placement })
        }}
      >
        <p className="sr-only" aria-live="polite">
          Card {index + 1} of {cards.length}: {card.title}
          {paused ? " (paused)" : ""}
        </p>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${card.id}-${index}`}
            className="absolute inset-0"
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0.15 : 0.25 }}
          >
            <CardView card={card} actions={actions} />
          </motion.div>
        </AnimatePresence>

        {/* Progress + controls sit above the cards */}
        <div className="absolute inset-x-0 top-0 z-10 px-3 pt-3" style={{ color: card.theme.fg }}>
          <div className="flex gap-1" aria-hidden="true">
            {cards.map((c, i) => (
              <div key={`${c.id}-${i}`} className="h-1 flex-1 overflow-hidden rounded-full" style={{ background: `${card.theme.fg}40` }}>
                <div
                  className="h-full rounded-full"
                  style={{
                    background: card.theme.fg,
                    width: i < index ? "100%" : i === index ? `${(autoAdvance ? progress : 1) * 100}%` : "0%",
                  }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between">
            <p className="truncate text-sm font-bold">
              {data.player.username}
              {data.isDemo ? " · sample" : ""}
            </p>
            <div className="flex gap-1">
              <button
                type="button"
                data-interactive=""
                onClick={toggleMusic}
                aria-label={music ? "Turn music off" : "Turn music on"}
                aria-pressed={music}
                className="flex size-11 items-center justify-center rounded-full outline-offset-2 focus-visible:outline-2"
                style={{ outlineColor: card.theme.fg }}
              >
                {music ? <Music className="size-5" /> : <VolumeX className="size-5" />}
              </button>
              <button
                type="button"
                data-interactive=""
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? "Play" : "Pause"}
                className="flex size-11 items-center justify-center rounded-full outline-offset-2 focus-visible:outline-2"
                style={{ outlineColor: card.theme.fg }}
              >
                {paused ? <Play className="size-5" /> : <Pause className="size-5" />}
              </button>
              <button
                type="button"
                data-interactive=""
                onClick={onClose}
                aria-label="Close"
                className="flex size-11 items-center justify-center rounded-full outline-offset-2 focus-visible:outline-2"
                style={{ outlineColor: card.theme.fg }}
              >
                <X className="size-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Visible prev/next for keyboard and screen-reader users */}
        <div className="sr-only focus-within:not-sr-only focus-within:absolute focus-within:bottom-2 focus-within:left-2 focus-within:z-20 focus-within:flex focus-within:gap-2">
          <button type="button" data-interactive="" onClick={() => go(-1)} className="rounded-full bg-white px-4 py-2 text-black">
            Previous card
          </button>
          <button type="button" data-interactive="" onClick={() => go(1)} className="rounded-full bg-white px-4 py-2 text-black">
            Next card
          </button>
        </div>
      </section>
    </div>
  )
}
