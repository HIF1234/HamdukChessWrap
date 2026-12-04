"use client"

import { useMemo, useState, type ReactNode } from "react"
import { Chess } from "chess.js"
import { motion, useReducedMotion } from "framer-motion"
import { Check, ExternalLink, X } from "lucide-react"
import type { Card, CardTheme } from "@/lib/cards"
import { Board, type BoardMark } from "./board"
import { cn } from "@/lib/utils"
import { Decor } from "./decor"

const fmt = (n: number) => Math.round(n).toLocaleString("en-US")

function Pop({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 16, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.4, delay, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  )
}

/** The question a card asks before it reveals itself (Spotify's "guess your top song" idea, for chess). */
export function AskView({ card, onAnswer }: { card: Card & { ask: NonNullable<Card["ask"]> }; onAnswer: (choice: string) => void }) {
  const t = card.theme
  return (
    <div className="relative isolate flex h-full w-full flex-col justify-center-safe overflow-y-auto overflow-x-hidden overscroll-contain px-6 pb-10 pt-24 [scrollbar-width:none]" style={{ background: t.bg, color: t.fg }}>
      <div className="absolute inset-0 -z-10">
        <Decor motif="dots" theme={t} />
      </div>
      <Pop>
        <p className="text-base font-bold uppercase tracking-[0.2em]" style={{ color: t.accent }}>
          {card.pidgin ? "Quick question o" : "Quick question"}
        </p>
        <h2 className="font-display mt-3 text-[2.1rem] font-extrabold leading-[1.05] text-balance" style={{ fontStretch: "110%" }}>
          {card.ask.question}
        </h2>
      </Pop>
      <div data-interactive="" className="mt-8 grid gap-3">
        {card.ask.options.map((o, i) => (
          <Pop key={o} delay={0.15 + i * 0.07}>
            <button
              type="button"
              data-interactive=""
              onClick={() => onAnswer(o)}
              className="flex min-h-14 w-full items-center rounded-2xl border-2 px-5 text-left text-lg font-bold transition-transform active:scale-[0.98]"
              style={{ borderColor: `${t.fg}55`, background: `${t.fg}14`, backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }}
            >
              {o}
            </button>
          </Pop>
        ))}
      </div>
      <p className="mt-6 text-sm opacity-75">{card.pidgin ? "Tap answer make you see di truth." : "Tap an answer to see the truth."}</p>
    </div>
  )
}

/** After the answer: a badge on the revealed card. */
export function Verdict({ right, guess, answer, theme, pidgin, friend }: { right: boolean; guess: string; answer: string; theme: CardTheme; pidgin?: boolean; friend?: boolean }) {
  return (
    <Pop className="pointer-events-none mb-4 self-start">
      <p
        className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold shadow-lg"
        style={right ? { background: "#008751", color: "#fff" } : { background: theme.fg, color: theme.bg }}
      >
        {right ? <Check className="size-4" aria-hidden="true" /> : <X className="size-4" aria-hidden="true" />}
        {right
          ? pidgin
            ? friend
              ? "You sabi dem well!"
              : "You sabi am!"
            : friend
              ? "You know them well."
              : "You knew it."
          : pidgin
            ? `You talk ${guess}. Na ${answer}.`
            : `You guessed ${guess}. It was ${answer}.`}
      </p>
    </Pop>
  )
}

function Frame({ theme, kicker, children }: { theme: CardTheme; kicker: string; children: ReactNode }) {
  return (
    <div className="relative isolate flex h-full w-full flex-col overflow-y-auto overflow-x-hidden overscroll-contain px-5 pb-10 pt-20 [scrollbar-width:none]" style={{ background: theme.bg, color: theme.fg }}>
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full opacity-30 blur-3xl" style={{ background: theme.accent }} />
      <p className="relative text-base font-bold uppercase tracking-[0.2em]" style={{ color: theme.accent }}>
        {kicker}
      </p>
      {children}
    </div>
  )
}

/** "What do you play here?": the position they reached most often, with them to move. */
export function YourMoveView({ card, answer, onAnswer }: { card: Extract<Card, { id: "your-move" }>; answer?: string; onAnswer: (san: string) => void }) {
  const t = card.theme
  const h = card.habit
  const top = h.moves[0]
  const mine = answer ? h.moves.find((m) => m.san === answer) : undefined
  const marks: BoardMark[] = answer ? [{ from: top.from, to: top.to, tone: mine && mine.san === top.san ? "good" : "info" }] : []
  return (
    <Frame theme={t} kicker="Your move">
      <h2 className="font-display relative mt-2 text-[1.7rem] font-extrabold leading-tight text-balance">{card.headline}</h2>
      <p className="relative mt-1 text-base opacity-80">
        {card.pidgin
          ? `Move ${h.moveNumber}, ${card.friend ? "dem" : "you"} be ${h.color}. ${answer ? "" : "Tap piece, then tap square."}`
          : `Move ${h.moveNumber}, ${card.friend ? "they're" : "you're"} ${h.color}. ${answer ? "" : "Tap a piece, then a square."}`}
      </p>
      <div className="relative mx-auto mt-4 w-full max-w-[min(22rem,46dvh)] shrink-0">
        <Board fen={answer ? played(h.fen, top.from + top.to) : h.fen} orientation={h.color} onMove={(m) => onAnswer(m.san)} disabled={Boolean(answer)} marks={marks} />
      </div>
      {answer && (
        <Pop className="relative mt-4" delay={0.1}>
          <p className="text-xl font-bold leading-snug">
            {card.friend
              ? card.pidgin
                ? mine
                  ? mine.san === top.san
                    ? `Na so! ${top.san}, ${fmt(top.count)} out of ${fmt(h.times)} times. You sabi dem game.`
                    : `${mine.san}: dem don play am ${fmt(mine.count)} times here. Dem usual na ${top.san} (${fmt(top.count)}).`
                  : `${answer} go be new thing for dem. Dem usual na ${top.san}: ${fmt(top.count)} out of ${fmt(h.times)} times.`
                : mine
                  ? mine.san === top.san
                    ? `Yes. ${top.san}, ${fmt(top.count)} of ${fmt(h.times)} times. You know their game.`
                    : `${mine.san}: they've played that ${fmt(mine.count)} times here. Their usual is ${top.san} (${fmt(top.count)}).`
                  : `${answer} would be new for them. Their usual is ${top.san}: ${fmt(top.count)} of ${fmt(h.times)} times.`
              : card.pidgin
              ? mine
                ? mine.san === top.san
                  ? `Na so! ${top.san}, ${fmt(top.count)} out of ${fmt(h.times)} times. E don enter your body.`
                  : `${mine.san}: you don play am ${fmt(mine.count)} times here. Your usual na ${top.san} (${fmt(top.count)}).`
                : `${answer} go be new thing. Your usual na ${top.san}: ${fmt(top.count)} out of ${fmt(h.times)} times.`
              : mine
                ? mine.san === top.san
                  ? `Yes. ${top.san}, ${fmt(top.count)} of ${fmt(h.times)} times. Muscle memory.`
                  : `${mine.san}: you've played that ${fmt(mine.count)} times here. Your usual is ${top.san} (${fmt(top.count)}).`
                : `${answer} would be new. Your usual is ${top.san}: ${fmt(top.count)} of ${fmt(h.times)} times.`}
          </p>
          {h.moves.length > 1 && (
            <ul className="mt-3 flex flex-wrap gap-2 text-sm font-bold">
              {h.moves.map((m) => (
                <li key={m.san} className="rounded-full px-3 py-1" style={{ background: `${t.fg}1A` }}>
                  {m.san} · {fmt(m.count)}
                </li>
              ))}
            </ul>
          )}
        </Pop>
      )}
    </Frame>
  )
}

/** The position after a move given as from+to (promotions become queens). */
function played(fen: string, uci: string): string {
  try {
    const g = new Chess(fen)
    g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: "q" })
    return g.fen()
  } catch {
    return fen
  }
}

/** "Finish it": the position before their most recent checkmate. Two tries; then the mate plays out. */
export function FinishItView({ card, answer, onAnswer }: { card: Extract<Card, { id: "finish-it" }>; answer?: string; onAnswer: (result: "hit" | "miss") => void }) {
  const t = card.theme
  const f = card.finisher
  const [misses, setMisses] = useState(0)
  const [last, setLast] = useState<{ from: string; to: string } | null>(null)
  const done = answer === "hit" || answer === "miss"
  const date = new Date(f.date).toLocaleDateString("en-GB", { day: "numeric", month: "long" })
  const [hit, setHit] = useState<string | null>(null)
  const solution = hit ?? f.answers[0]
  const endFen = useMemo(() => played(f.fen, solution), [f.fen, solution])
  const marks: BoardMark[] = done
    ? [{ from: solution.slice(0, 2), to: solution.slice(2, 4), tone: answer === "hit" ? "good" : "info" }]
    : last
      ? [{ ...last, tone: "bad" }]
      : []

  return (
    <Frame theme={t} kicker="Finish it">
      <h2 className="font-display relative mt-2 text-[1.7rem] font-extrabold leading-tight text-balance">{card.headline}</h2>
      <p className="relative mt-1 text-base opacity-80">
        {card.pidgin
          ? `Against ${f.opponent}, ${date}. ${card.friend ? "Dem" : "You"} be ${f.color}. Mate in one.`
          : `Against ${f.opponent}, ${date}. ${card.friend ? "They're" : "You're"} ${f.color}. Mate in one.`}
      </p>
      <div className="relative mx-auto mt-4 w-full max-w-[min(22rem,46dvh)] shrink-0">
        <Board
          fen={done ? endFen : f.fen}
          orientation={f.color}
          disabled={done}
          marks={marks}
          onMove={(m) => {
            if (f.answers.includes(m.from + m.to)) {
              setHit(m.from + m.to)
              onAnswer("hit")
            }
            else if (misses >= 1) onAnswer("miss")
            else {
              setMisses(1)
              setLast({ from: m.from, to: m.to })
            }
          }}
        />
      </div>
      <div className="relative mt-4 min-h-24" aria-live="polite">
        {!done && misses > 0 && <p className="text-xl font-bold">{card.pidgin ? "No be mate. Try again." : "Not mate. One more try."}</p>}
        {done && (
          <Pop>
            <p className={cn("text-xl font-bold leading-snug")}>
              {card.friend
                ? card.pidgin
                  ? answer === "hit"
                    ? "Checkmate! Your eye sharp."
                    : `Na ${f.played}. Dem find am dat day.`
                  : answer === "hit"
                    ? "Checkmate. Sharp eyes."
                    : `It was ${f.played}. They found it on the day.`
                : card.pidgin
                ? answer === "hit"
                  ? "Checkmate! You still get am."
                  : `Na ${f.played}. You find am dat day, na im matter.`
                : answer === "hit"
                  ? "Checkmate. Still got it."
                  : `It was ${f.played}. You found it on the day, that's what counts.`}
            </p>
            {f.url && (
              <a
                data-interactive=""
                href={f.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-4 text-base font-bold"
                style={{ borderColor: t.fg }}
              >
                {card.pidgin ? "Watch di game" : "Watch the game"} <ExternalLink className="size-4" aria-hidden="true" />
              </a>
            )}
          </Pop>
        )}
      </div>
    </Frame>
  )
}
