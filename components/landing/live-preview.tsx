"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { buildCards, type Card } from "@/lib/cards"
import { CardView, type CardActions } from "@/components/wrap/card-views"
import { unlockAudio } from "@/lib/music"
import type { ChessWrapData } from "@/lib/types"

// Cards that read well small and show the range of the wrap.
const PICKS: Card["id"][] = ["games", "top-openings", "rating", "when", "personality", "bot-twin", "summary"]
const EVERY_MS = 3200
// Cards are laid out for a 390 px phone and scaled into the frame.
const W = 390
const H = 844

const noop = () => {}
const ACTIONS: CardActions = { onShare: noop, onDownload: noop, onReplay: noop, onReview: noop, shareLabel: "Share" }

/**
 * Plan §6: the sample wrap playing in a phone frame beside the form, so the
 * landing shows what people get. Decorative: the real thing is one tap away.
 */
export function LivePreview() {
  const reduce = useReducedMotion()
  const [width, setWidth] = useState(240)
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 768px)")
    const set = () => setWidth(wide.matches ? 300 : 240)
    set()
    wide.addEventListener("change", set)
    return () => wide.removeEventListener("change", set)
  }, [])
  const [data, setData] = useState<ChessWrapData | null>(null)
  const [i, setI] = useState(0)

  // Load the sample after the page has settled, so it never competes with the form.
  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      import("@/lib/demo").then((m) => m.loadDemoWrap()).then((d) => live && setData(d))
    }, 400)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [])

  const cards = useMemo(() => {
    if (!data) return []
    const all = buildCards(data)
    return PICKS.map((id) => all.find((c) => c.id === id)).filter((c): c is Card => Boolean(c))
  }, [data])

  useEffect(() => {
    if (reduce || cards.length < 2) return
    const t = setInterval(() => setI((n) => (n + 1) % cards.length), EVERY_MS)
    return () => clearInterval(t)
  }, [reduce, cards.length])

  const scale = width / W
  const card = reduce ? cards.at(-1) : cards[i]

  return (
    <div className="flex flex-col items-center gap-4">
      <div
        aria-hidden="true"
        inert
        className="relative overflow-hidden rounded-[2.25rem] border-[6px] border-black bg-black shadow-[12px_12px_0_#000]"
        style={{ width: width + 12, height: H * scale + 12 }}
      >
        <div className="pointer-events-none origin-top-left select-none" style={{ width: W, height: H, transform: `scale(${scale})` }}>
          {card ? (
            <AnimatePresence initial={false}>
              <motion.div
                key={card.id}
                className="absolute inset-0"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35 }}
              >
                <CardView card={card} actions={ACTIONS} />
              </motion.div>
            </AnimatePresence>
          ) : (
            <div className="h-full w-full bg-[#1D2A6E]" />
          )}
          {cards.length > 0 && (
            <div className="absolute inset-x-0 top-0 z-10 flex gap-1 px-3 pt-3">
              {cards.map((c, n) => (
                <div key={c.id} className="h-1 flex-1 rounded-full" style={{ background: card?.theme.fg ?? "#fff", opacity: n <= i ? 0.95 : 0.3 }} />
              ))}
            </div>
          )}
        </div>
      </div>
      <Link
        href="/w/demo"
        onClick={unlockAudio}
        className="inline-flex min-h-11 items-center rounded-full border-2 border-black px-5 text-base font-bold outline-offset-4 outline-black hover:bg-black/5 focus-visible:outline-2"
      >
        Watch a sample wrap
      </Link>
    </div>
  )
}
