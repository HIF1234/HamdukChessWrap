"use client"

import { motion, useReducedMotion } from "framer-motion"
import { Download, ExternalLink, RotateCcw, Share2, BookOpen, Clapperboard } from "lucide-react"
import type { Card, CardTheme, SummaryModel } from "@/lib/cards"
import { StretchNumber, fitSize } from "./stretch-number"
import { cn } from "@/lib/utils"
import { AskView, FinishItView, Verdict, YourMoveView } from "./interactive-cards"
import { Decor, MotifContext, useMotif, type Motif } from "./decor"
import { Piece } from "./board"
import { createContext, useContext, type ReactNode } from "react"

const VerdictContext = createContext<ReactNode>(null)

// One background pattern per card, so the story never looks the same twice in a row.
const MOTIFS: Partial<Record<Card["id"], Motif>> = {
  intro: "kente",
  passport: "dots",
  games: "rings",
  colours: "fan",
  "hamduk-rank": "kente",
  sound: "bars",
  "top-openings": "fan",
  "top-opening": "rings",
  rating: "bars",
  when: "dots",
  rival: "fan",
  scalp: "rings",
  streaks: "kente",
  endings: "dots",
  personality: "rings",
  "coach-note": "dots",
  "bot-twin": "fan",
  outro: "kente",
}

export interface CardActions {
  onShare: () => void
  onDownload: () => void
  onReplay: () => void
  onReview: () => void
  /** "Share", or e.g. "Saving link…" while the wrap is being saved */
  shareLabel: string
  downloading?: boolean
  /** Status video: shown when this browser can make one */
  canVideo?: boolean
  onShareVideo?: () => void
  /** 0–1 while the video is being made; "ready" when made but not yet shared */
  video?: number | "ready" | null
  /** Answers to the cards' questions and board puzzles, by card id */
  answers?: Record<string, string>
  onAnswer?: (cardId: string, answer: string) => void
}

const fmt = (n: number) => Math.round(n).toLocaleString("en-US")
const pct = (n: number) => `${Math.round(n * 100)}%`

/** One entrance moment per card (plan §6); none with reduced motion. */
function Enter({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  )
}

function Shell({ theme, children, footnote, className }: { theme: CardTheme; children: ReactNode; footnote?: string; className?: string }) {
  const motif = useMotif()
  const verdict = useContext(VerdictContext)
  return (
    <div
      className={cn("relative isolate flex h-full w-full flex-col overflow-y-auto overflow-x-hidden overscroll-contain px-6 pb-8 pt-24 [scrollbar-width:none]", className?.replace(/\bjustify-center\b/, "justify-center-safe"))}
      style={{ background: theme.bg, color: theme.fg }}
    >
      <div className="absolute inset-0 -z-10">
        <Decor motif={motif} theme={theme} />
      </div>
      {verdict}
      {children}
      {footnote && <p className="mt-auto pt-4 text-sm opacity-80">{footnote}</p>}
    </div>
  )
}

/** The coach speaking: the Hamduk logo as their avatar, words in a chat bubble. */
function CoachBubble({ children, theme, delay = 0 }: { children: ReactNode; theme: CardTheme; delay?: number }) {
  return (
    <Enter delay={delay} className="flex items-start gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/hamduk-logo.png" alt="" width={36} height={36} className="mt-1 size-9 shrink-0 rounded-full ring-2 ring-white/40" />
      <p
        className="rounded-2xl rounded-tl-md px-4 py-3 text-lg leading-snug shadow-sm"
        style={{ background: `${theme.fg}1A`, backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }}
      >
        {children}
      </p>
    </Enter>
  )
}

function Headline({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cn("text-[1.65rem] font-bold leading-tight text-balance", className)}>{children}</h2>
}

/** Links and buttons inside a card: never trigger the story's tap navigation. */
const interactive = "data-interactive"

function ActionLink({ href, children, theme, variant = "solid" }: { href: string; children: ReactNode; theme: CardTheme; variant?: "solid" | "outline" }) {
  return (
    <a
      {...{ [interactive]: "" }}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-base font-bold outline-offset-4 focus-visible:outline-2"
      style={
        variant === "solid"
          ? { background: theme.fg, color: theme.bg, outlineColor: theme.fg }
          : { border: `2px solid ${theme.fg}`, color: theme.fg, outlineColor: theme.fg }
      }
    >
      {children}
    </a>
  )
}

function ActionButton({ onClick, children, theme, variant = "solid", disabled }: { onClick: () => void; children: ReactNode; theme: CardTheme; variant?: "solid" | "outline"; disabled?: boolean }) {
  return (
    <button
      {...{ [interactive]: "" }}
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-base font-bold outline-offset-4 focus-visible:outline-2 disabled:opacity-60"
      style={
        variant === "solid"
          ? { background: theme.fg, color: theme.bg, outlineColor: theme.fg }
          : { border: `2px solid ${theme.fg}`, color: theme.fg, outlineColor: theme.fg }
      }
    >
      {children}
    </button>
  )
}

function Bars({ rows, theme }: { rows: { label: string; value: number; display: string }[]; theme: CardTheme }) {
  const max = Math.max(...rows.map((r) => r.value), 1)
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => (
        <Enter key={r.label} delay={0.15 + i * 0.08}>
          <li>
            <div className="mb-1 flex justify-between text-base font-bold">
              <span>{r.label}</span>
              <span>{r.display}</span>
            </div>
            <div className="h-3 w-full rounded-full" style={{ background: `${theme.fg}26` }}>
              <div className="h-3 rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: theme.accent }} />
            </div>
          </li>
        </Enter>
      ))}
    </ul>
  )
}

function Sparkline({ points, color }: { points: number[]; color: string }) {
  if (points.length < 2) return null
  const min = Math.min(...points)
  const max = Math.max(...points)
  const span = max - min || 1
  const d = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${(i / (points.length - 1)) * 300},${100 - ((p - min) / span) * 90 - 5}`)
    .join(" ")
  return (
    <svg viewBox="0 0 300 100" className="h-32 w-full" role="img" aria-label="Rating over the year">
      <path d={d} fill="none" stroke={color} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

export function SummaryCardFace({ summary, compact }: { summary: SummaryModel; compact?: boolean }) {
  return (
    <div className={cn("flex flex-col rounded-3xl border-4 border-black bg-[#FFC20E] text-black", compact ? "gap-3 p-5" : "gap-4 p-6")}>
      <div className="flex justify-between text-sm font-bold">
        <span>Hamduk Chess Wrap {summary.year}</span>
        <span className="font-normal">{summary.platformLabel}</span>
      </div>
      <div>
        <p
          className="font-display font-extrabold leading-none [overflow-wrap:anywhere]"
          style={{ fontStretch: "115%", fontSize: `min(2.25rem, ${(90 / Math.max(summary.username.length, 1)).toFixed(1)}cqw)` }}
        >
          {summary.username}
        </p>
        <p className="mt-1 text-base font-bold">{summary.personality}</p>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 border-y-4 border-black py-3">
        {summary.stats.map((s) => (
          <div key={s.label}>
            <p className="font-display text-3xl font-extrabold leading-none" style={{ fontStretch: "115%" }}>
              {s.value}
            </p>
            <p className="text-sm">{s.label}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4 text-sm">
        {[
          [summary.listTitle, summary.list],
          [summary.secondTitle, summary.second],
        ]
          .filter(([title, items]) => title && items.length)
          .map(([title, items]) => (
            <div key={title as string} className="min-w-0">
              <p className="mb-1 font-bold">{title}</p>
              <ol className="space-y-0.5">
                {(items as string[]).slice(0, 5).map((item, i) => (
                  <li key={item} className="flex gap-2 truncate">
                    <span className="font-display font-extrabold">{i + 1}</span>
                    <span className="truncate">{item}</span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
      </div>
      {summary.isDemo && <p className="text-xs font-bold">Sample wrap: not a real player</p>}
    </div>
  )
}

/** Cards that wait for the player: a question, or a board puzzle. */
export function isInteractive(card: Card): boolean {
  if (card.friend) return false // shared links: everything is already revealed
  return Boolean(card.ask) || card.id === "your-move" || card.id === "finish-it"
}

export function CardView({ card, actions }: { card: Card; actions: CardActions }) {
  const answer = actions.answers?.[card.id]
  const answerWith = (value: string) => actions.onAnswer?.(card.id, value)
  if (card.ask && answer === undefined) return <AskView card={card as Card & { ask: NonNullable<Card["ask"]> }} onAnswer={answerWith} />
  const verdict = card.ask && answer !== undefined ? <Verdict right={answer === card.ask.answer} guess={answer} answer={card.ask.answer} theme={card.theme} pidgin={card.pidgin} /> : null
  return (
    <MotifContext.Provider value={MOTIFS[card.id]}>
      <VerdictContext.Provider value={verdict}>{CardBody({ card, actions, answer, answerWith })}</VerdictContext.Provider>
    </MotifContext.Provider>
  )
}

function CardBody({ card, actions, answer, answerWith }: { card: Card; actions: CardActions; answer?: string; answerWith: (v: string) => void }) {
  const t = card.theme
  switch (card.id) {
    case "your-move":
      return <YourMoveView card={card} answer={answer} onAnswer={answerWith} />
    case "finish-it":
      return <FinishItView card={card} answer={answer} onAnswer={answerWith} />
    case "intro":
      return (
        <Shell theme={t} className="justify-center">
          {card.isDemo && (
            <span className="mb-6 self-start rounded-full bg-black px-3 py-1 text-sm font-bold text-[#FFC20E]">Sample wrap</span>
          )}
          <p className="text-lg font-bold">Hamduk Chess Wrap</p>
          <StretchNumber value={card.year} format={(n) => String(Math.round(n))} from={50} to={125} maxRem={7} />
          <Enter delay={0.6}>
            <Headline className="mt-6">{card.headline}</Headline>
            <p className="mt-6 text-base opacity-80">{card.pidgin ? "Tap make we start" : "Tap to begin"}</p>
          </Enter>
        </Shell>
      )

    case "games":
      return (
        <Shell theme={t} className="justify-center" footnote={card.footnote}>
          <StretchNumber value={card.games} maxRem={5.5} style={{ color: t.accent }} />
          <Enter delay={0.5}>
            <Headline className="mt-6">{card.headline}</Headline>
            {card.detail && <p className="mt-3 text-xl">{card.detail}</p>}
          </Enter>
        </Shell>
      )

    case "passport":
      return (
        <Shell theme={t} footnote={card.detail} className="pt-20">
          <p className="text-base font-bold uppercase tracking-[0.2em]" style={{ color: t.accent }}>
            Your chess passport
          </p>
          <Enter delay={0.05}>
            <div
              className="relative mt-4 overflow-hidden rounded-3xl p-5 text-black shadow-[0_14px_40px_rgba(0,0,0,0.3)]"
              style={{ background: "linear-gradient(160deg,#FFFDF5 0%,#F3EBD3 100%)" }}
            >
              {/* faint guilloche-style rings, like a real passport page */}
              <svg aria-hidden="true" viewBox="0 0 200 200" className="pointer-events-none absolute -right-16 -top-16 size-56 opacity-[0.12]">
                {[90, 78, 66, 54, 42, 30].map((r) => (
                  <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="#008751" strokeWidth="2" strokeDasharray="3 5" />
                ))}
              </svg>
              <p
                className="font-display relative font-extrabold leading-tight [overflow-wrap:anywhere]"
                style={{ fontStretch: "110%", fontSize: fitSize(card.username, 2) }}
              >
                {card.chessTitle && <span className="mr-2 rounded-md bg-[#E4572E] px-1.5 align-middle text-[0.6em] text-white">{card.chessTitle}</span>}
                {card.username}
              </p>
              <div className="relative mt-3 flex items-center gap-4">
                {card.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={card.avatar}
                    alt=""
                    width={72}
                    height={72}
                    referrerPolicy="no-referrer"
                    className="size-18 shrink-0 rounded-2xl object-cover ring-4 ring-white"
                    onError={(e) => (e.currentTarget.style.display = "none")}
                  />
                ) : (
                  <span aria-hidden="true" className="grid size-18 shrink-0 place-items-center rounded-2xl bg-[#008751]/10 text-5xl">
                    {card.flag ?? "♟️"}
                  </span>
                )}
                <div className="min-w-0">
                  {card.country && (
                    <p className="text-lg font-bold">
                      {card.avatar && card.flag ? `${card.flag} ` : ""}
                      {card.country}
                    </p>
                  )}
                  <p className="text-base opacity-75">
                    {card.platform}
                    {card.tenure ? ` · member for ${card.tenure}` : ""}
                  </p>
                </div>
              </div>
              {card.stamps.length > 0 && (
                <ul className="relative mt-4 flex flex-wrap gap-2">
                  {card.stamps.map((s, i) => (
                    <li
                      key={s}
                      className="rounded-lg border-2 border-dashed px-2.5 py-1 text-sm font-extrabold uppercase tracking-wide"
                      style={{ borderColor: ["#008751", "#9E1B4F", "#1D2A6E", "#E4572E"][i % 4], color: ["#008751", "#9E1B4F", "#1D2A6E", "#E4572E"][i % 4], rotate: `${[-3, 2, -1, 3][i % 4]}deg` }}
                    >
                      {s}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Enter>
          {card.allTime.length > 0 && (
            <div className="mt-4 grid grid-cols-2 gap-3">
              {card.allTime.map((a, i) => (
                <Enter key={a.label} delay={0.3 + i * 0.1}>
                  <div className="h-full rounded-2xl px-4 py-3" style={{ background: `${t.fg}1A`, backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }}>
                    <p className="font-display text-3xl font-extrabold leading-none">{a.value}</p>
                    <p className="mt-1 text-sm font-bold opacity-85">{a.label}</p>
                  </div>
                </Enter>
              ))}
            </div>
          )}
          <Enter delay={0.6}>
            <Headline className="mt-5 text-[1.4rem]">{card.headline}</Headline>
          </Enter>
        </Shell>
      )

    case "colours":
      return (
        <Shell theme={t} className="justify-center">
          <p className="text-base font-bold uppercase tracking-[0.2em]">White or Black?</p>
          <div className="mt-6 grid grid-cols-2 gap-4">
            {([["w", card.white], ["b", card.black]] as const).map(([c, s], i) => (
              <Enter key={c} delay={0.1 + i * 0.15}>
                <div
                  className="flex flex-col items-center rounded-3xl p-4 shadow-[0_10px_30px_rgba(0,0,0,0.2)]"
                  style={{ background: c === "w" ? "#FFFFFF" : "#141414", color: c === "w" ? "#000" : "#FFF" }}
                >
                  <Piece type="k" color={c} outline={c === "b" ? "#FFFFFF" : undefined} className="h-20 w-20" />
                  <StretchNumber value={s.winRate} format={(n) => `${Math.round(n)}%`} maxRem={3.2} />
                  <p className="text-base font-bold">wins</p>
                  <p className="text-sm opacity-75">{fmt(s.games)} games</p>
                </div>
              </Enter>
            ))}
          </div>
          <Enter delay={0.5}>
            <Headline className="mt-6">{card.headline}</Headline>
          </Enter>
        </Shell>
      )

    case "hamduk-rank":
      return (
        <Shell theme={t} className="justify-center">
          <StretchNumber value={card.rank} format={(n) => `#${fmt(n)}`} maxRem={6} />
          <Enter delay={0.5}>
            <Headline className="mt-6">{card.headline}</Headline>
            <div className="mt-8">
              <ActionLink href={card.profileUrl} theme={t} variant="outline">
                See your profile <ExternalLink className="size-4" />
              </ActionLink>
            </div>
          </Enter>
        </Shell>
      )

    case "sound":
      return (
        <Shell theme={t} footnote={card.footnote}>
          <p className="text-lg font-bold" style={{ color: t.accent }}>Your sound</p>
          <p className="font-display font-extrabold leading-none" style={{ fontStretch: "130%", fontSize: fitSize(card.rows[0].label, 4.5) }}>
            {card.rows[0].label}
          </p>
          <Enter delay={0.2}>
            <Headline className="mt-6">{card.headline}</Headline>
          </Enter>
          <div className="mt-8">
            <Bars theme={t} rows={card.rows.map((r) => ({ label: r.label, value: r.share, display: pct(r.share) }))} />
          </div>
        </Shell>
      )

    case "top-openings":
      return (
        <Shell theme={t}>
          <Headline className="mb-6 text-3xl">{card.headline}</Headline>
          <ol className="space-y-4">
            {card.rows.map((r, i) => (
              <Enter key={r.name} delay={0.1 + i * 0.1}>
                <li className="flex items-baseline gap-4">
                  <span className="font-display w-10 shrink-0 text-5xl font-extrabold" style={{ fontStretch: "120%" }}>
                    {i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xl font-bold leading-tight">{r.name}</span>
                    <span className="block text-base opacity-85">
                      {fmt(r.games)} games · {Math.round(r.winRate)}% wins
                    </span>
                  </span>
                </li>
              </Enter>
            ))}
          </ol>
        </Shell>
      )

    case "top-opening":
      return (
        <Shell theme={t}>
          {card.line && (
            <p
              aria-hidden="true"
              className="font-display pointer-events-none absolute inset-0 break-words p-4 pt-20 text-[3.4rem] font-extrabold leading-[0.95] opacity-15"
              style={{ fontStretch: "80%" }}
            >
              {`${card.line} `.repeat(4)}
            </p>
          )}
          <div className="relative mt-auto">
            <p className="text-lg font-bold">Your number one opening</p>
            <p className="font-display text-5xl font-extrabold leading-none" style={{ fontStretch: "110%" }}>
              {card.name}
            </p>
            <Enter delay={0.3}>
              <Headline className="mt-5 text-xl">{card.headline}</Headline>
              <div className="mt-6 flex gap-8">
                <div>
                  <StretchNumber value={card.games} className="text-5xl" />
                  <p className="text-sm">games</p>
                </div>
                <div>
                  <StretchNumber value={card.winRate} format={(n) => `${Math.round(n)}%`} className="text-5xl" />
                  <p className="text-sm">won</p>
                </div>
              </div>
            </Enter>
          </div>
        </Shell>
      )

    case "rating":
      return (
        <Shell theme={t}>
          <p className="text-lg font-bold" style={{ color: t.accent }}>Your rating journey</p>
          <p className="font-display mt-2 text-3xl font-extrabold opacity-85">
            {fmt(card.start)} <span aria-hidden="true">→</span>
          </p>
          <StretchNumber value={card.end} maxRem={5.5} style={{ color: t.accent }} />
          <Enter delay={0.3}>
            <Sparkline points={card.points} color={t.accent} />
            <Headline className="mt-4">{card.headline}</Headline>
            <p className="mt-2 text-xl">{card.detail}</p>
          </Enter>
          {card.coach && (
            <div className="mt-6">
              <CoachBubble theme={t} delay={0.8}>
                {card.coach}
              </CoachBubble>
            </div>
          )}
        </Shell>
      )

    case "when": {
      const maxH = Math.max(...card.hours, 1)
      const maxD = Math.max(...card.days.map((d) => d.games), 1)
      return (
        <Shell theme={t} footnote={card.footnote}>
          <Headline>{card.headline}</Headline>
          <Enter delay={0.2} className="mt-8">
            <p className="mb-2 text-sm font-bold" style={{ color: t.accent }}>Hour of day</p>
            <div className="flex h-28 items-end gap-[3px]" role="img" aria-label="Games by hour of day">
              {card.hours.map((n, h) => (
                <div key={h} className="flex-1 rounded-t-sm" style={{ height: `${(n / maxH) * 100}%`, minHeight: 2, background: h >= 20 || h < 6 ? t.accent : `${t.fg}66` }} />
              ))}
            </div>
            <div className="mt-1 flex justify-between text-xs opacity-80">
              <span>midnight</span><span>6 am</span><span>noon</span><span>6 pm</span>
            </div>
          </Enter>
          <Enter delay={0.35} className="mt-8">
            <p className="mb-2 text-sm font-bold" style={{ color: t.accent }}>Day of week</p>
            <div className="flex h-24 items-end gap-2" role="img" aria-label="Games by day of week">
              {card.days.map((d) => (
                <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
                  <div className="w-full rounded-t-md" style={{ height: `${(d.games / maxD) * 80}px`, minHeight: 2, background: t.accent }} />
                  <span className="text-xs">{d.day.slice(0, 3)}</span>
                </div>
              ))}
            </div>
          </Enter>
        </Shell>
      )
    }

    case "rival":
      return (
        <Shell theme={t} className="justify-center" footnote={card.footnote}>
          <p className="text-lg font-bold" style={{ color: t.accent }}>Your rival</p>
          <p
            className="font-display font-extrabold leading-none [overflow-wrap:anywhere]"
            style={{ fontStretch: "110%", fontSize: `min(3rem, ${(190 / Math.max(card.name.length, 1)).toFixed(1)}cqw)` }}
          >
            {card.name}
          </p>
          <p className="font-display mt-6 font-extrabold leading-none" style={{ fontStretch: "120%", color: t.accent, fontSize: fitSize(card.record, 3.75) }}>
            {card.record}
          </p>
          <p className="text-sm">wins – losses – draws</p>
          <Enter delay={0.3}>
            <Headline className="mt-6 text-xl">{card.headline}</Headline>
            {card.detail && <p className="mt-3 text-lg">{card.detail}</p>}
          </Enter>
        </Shell>
      )

    case "scalp":
      return (
        <Shell theme={t} className="justify-center" footnote={card.footnote}>
          <p className="text-lg font-bold">{card.pidgin ? "Di biggest person wey you beat" : "Your biggest scalp"}</p>
          <StretchNumber value={card.rating} maxRem={6} />
          <Enter delay={0.5}>
            <Headline className="mt-4">{card.headline}</Headline>
            <p className="mt-2 text-lg">Opponent: {card.opponent}</p>
            {card.url && (
              <div className="mt-8">
                <ActionLink href={card.url} theme={t}>
                  View the game <ExternalLink className="size-4" />
                </ActionLink>
              </div>
            )}
          </Enter>
        </Shell>
      )

    case "streaks":
      return (
        <Shell theme={t} className="justify-center" footnote={card.footnote}>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <StretchNumber value={card.winStreak} maxRem={5} />
              <p className="text-base font-bold">wins in a row</p>
            </div>
            <div>
              <StretchNumber value={card.dayStreak} maxRem={5} />
              <p className="text-base font-bold">days straight</p>
            </div>
          </div>
          <Enter delay={0.5}>
            <Headline className="mt-8">{card.headline}</Headline>
            <p className="mt-2 text-xl">{card.detail}</p>
          </Enter>
        </Shell>
      )

    case "endings":
      return (
        <Shell theme={t} footnote={card.footnote}>
          <p className="text-lg font-bold">{card.pidgin ? "How you dey win" : "How you win"}</p>
          <Headline className="mt-2">{card.headline}</Headline>
          <div className="mt-8">
            <Bars theme={t} rows={card.rows.map((r) => ({ label: r.label, value: r.count, display: fmt(r.count) }))} />
          </div>
        </Shell>
      )

    case "personality":
      return (
        <Shell theme={t} className="justify-center">
          <p className="text-lg font-bold" style={{ color: t.accent }}>Your chess personality</p>
          <Enter>
            <p className="font-display mt-2 text-5xl font-extrabold leading-none" style={{ fontStretch: "115%" }}>
              {card.name}
            </p>
          </Enter>
          <Enter delay={0.3}>
            <Headline className="mt-6 text-xl font-normal">{card.tagline}</Headline>
            <p className="mt-8 text-sm opacity-85">Why: {card.reason}</p>
          </Enter>
        </Shell>
      )

    case "coach-note":
      return (
        <Shell theme={t}>
          <p className="text-base font-bold uppercase tracking-[0.2em]" style={{ color: t.accent }}>
            {card.pidgin ? "Wetin Coach talk" : "Coach's take"}
          </p>
          <Enter>
            <h2 className="font-display mt-2 text-[2rem] font-extrabold leading-[1.05] text-balance" style={{ fontStretch: "110%" }}>
              {card.headline}
            </h2>
          </Enter>
          <div className="mt-7 space-y-3">
            {card.lines.map((line, i) => (
              <CoachBubble key={i} theme={t} delay={0.5 + i * 0.6}>
                {line}
              </CoachBubble>
            ))}
          </div>
        </Shell>
      )

    case "bot-twin":
      return (
        <Shell theme={t}>
          <p className="text-lg font-bold">Your Hamduk bot twin</p>
          <Enter className="mt-4 flex items-center gap-4">
            <div
              aria-hidden="true"
              className="font-display flex size-24 shrink-0 items-center justify-center rounded-full border-4 text-4xl font-extrabold"
              style={{ borderColor: t.fg }}
            >
              {card.bot.name
                .split(" ")
                .map((w) => w[0])
                .join("")
                .slice(0, 2)}
            </div>
            <div>
              <p className="font-display text-4xl font-extrabold leading-none" style={{ fontStretch: "110%" }}>
                {card.bot.name}
              </p>
              <p className="mt-1 text-lg">
                {card.bot.rating} · {card.bot.hometown}
                {card.bot.tier === "plus" && (
                  <span className="ml-2 rounded-full px-2 py-0.5 text-sm font-bold" style={{ background: t.fg, color: t.bg }}>
                    Plus
                  </span>
                )}
              </p>
            </div>
          </Enter>
          <Enter delay={0.3}>
            <Headline className="mt-8 text-xl">{card.headline}</Headline>
          </Enter>
          <div className="mt-auto flex flex-col gap-3">
            <ActionLink href={card.playUrl} theme={t}>
              Play {card.bot.name}
            </ActionLink>
            {card.warmUp && card.warmUpUrl && (
              <ActionLink href={card.warmUpUrl} theme={t} variant="outline">
                Warm up with {card.warmUp.name} (free)
              </ActionLink>
            )}
          </div>
        </Shell>
      )

    case "summary":
      return (
        <Shell theme={t} className="pt-20">
          <Enter>
            <SummaryCardFace summary={card.summary} compact />
          </Enter>
          {actions.canVideo && (
            <div className="mt-auto grid pt-4">
              <ActionButton
                onClick={() => actions.onShareVideo?.()}
                theme={{ bg: "#000", fg: "#FFC20E", accent: "#FFC20E" }}
                disabled={typeof actions.video === "number"}
              >
                <Clapperboard className="size-4" />
                {typeof actions.video === "number"
                  ? `Making your video… ${Math.round(actions.video * 100)}%`
                  : actions.video === "ready"
                    ? "Share your video"
                    : "Share a video for your status"}
              </ActionButton>
            </div>
          )}
          <div className={cn("grid grid-cols-2 gap-3 pt-3", !actions.canVideo && "mt-auto pt-4")}>
            <ActionButton onClick={actions.onDownload} theme={{ bg: "#000", fg: "#FFC20E", accent: "#FFC20E" }} disabled={actions.downloading}>
              <Download className="size-4" /> {actions.downloading ? "Making…" : "Save image"}
            </ActionButton>
            <ActionButton onClick={actions.onShare} theme={{ bg: "#000", fg: "#FFFFFF", accent: "#FFF" }} variant="outline">
              <Share2 className="size-4" /> {actions.shareLabel}
            </ActionButton>
          </div>
        </Shell>
      )

    case "outro":
      return (
        <Shell theme={t} className="justify-center">
          <Enter>
            <p className="font-display text-5xl font-extrabold leading-none" style={{ fontStretch: "115%", color: t.accent }}>
              {card.headline}
            </p>
            <p className="mt-6 text-xl">{card.detail}</p>
          </Enter>
          <div className="mt-10 flex flex-col gap-3">
            {card.friend && (
              <a
                data-interactive=""
                href="/"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#FFC20E] px-6 text-base font-bold text-black outline-offset-4 focus-visible:outline-2"
              >
                {card.pidgin ? "Make my own wrap" : "Make my wrap"}
              </a>
            )}
            <ActionButton onClick={actions.onReview} theme={{ bg: "#000", fg: "#FFC20E", accent: "#FFC20E" }} variant={card.friend ? "outline" : "solid"}>
              <BookOpen className="size-4" /> {card.friend ? "See their Year in Review" : "See your Year in Review"}
            </ActionButton>
            <ActionLink href={card.playUrl} theme={t} variant="outline">
              Play on Hamduk Chess
            </ActionLink>
            <ActionButton onClick={actions.onReplay} theme={t} variant="outline">
              <RotateCcw className="size-4" /> Replay
            </ActionButton>
          </div>
        </Shell>
      )
  }
}
