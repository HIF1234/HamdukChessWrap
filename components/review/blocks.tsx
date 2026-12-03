import type { ReactNode } from "react"
import type { DailyActivity } from "@/lib/types"
import { cn } from "@/lib/utils"
import { formatDate } from "@/lib/review"
import { DRAW, LOSS, WIN } from "./charts"

export const fmt = (n: number) => Math.round(n).toLocaleString("en-US")
export const pctText = (n: number) => `${Math.round(n)}%`

export function Stat({ value, label, hint }: { value: ReactNode; label: string; hint?: string }) {
  return (
    <div className="min-w-0">
      <p
        className={cn(
          "font-display font-extrabold leading-none tabular-nums [overflow-wrap:anywhere]",
          // Names and dates are longer than numbers: one size down so they fit a half-width column.
          typeof value === "string" && value.length > 8 ? "text-2xl md:text-3xl" : "text-3xl md:text-4xl",
        )}
        style={{ fontStretch: "110%" }}
      >
        {value}
      </p>
      <p className="mt-1 text-sm font-bold">{label}</p>
      {hint && <p className="text-xs text-black/70">{hint}</p>}
    </div>
  )
}

export function StatGrid({ children, cols = 4 }: { children: ReactNode; cols?: 2 | 3 | 4 }) {
  return (
    <div className={cn("grid grid-cols-2 gap-x-4 gap-y-6", cols === 3 && "md:grid-cols-3", cols === 4 && "md:grid-cols-4")}>{children}</div>
  )
}

export function SubHeading({ children }: { children: ReactNode }) {
  return <h3 className="mb-3 mt-8 text-lg font-bold">{children}</h3>
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border-2 border-dashed border-black/30 px-4 py-3 text-base">{children}</p>
}

/** Win / draw / loss proportions as one bar, with the numbers spelled out for screen readers. */
export function WdlBar({ wins, draws, losses, className }: { wins: number; draws: number; losses: number; className?: string }) {
  const total = wins + draws + losses || 1
  return (
    <div className={cn("flex h-2.5 w-full overflow-hidden rounded-full bg-black/10", className)} role="img" aria-label={`${wins} wins, ${draws} draws, ${losses} losses`}>
      <div style={{ width: `${(wins / total) * 100}%`, background: WIN }} />
      <div style={{ width: `${(draws / total) * 100}%`, background: DRAW }} />
      <div style={{ width: `${(losses / total) * 100}%`, background: LOSS }} />
    </div>
  )
}

export function Donut({ wins, draws, losses }: { wins: number; draws: number; losses: number }) {
  const total = wins + draws + losses || 1
  const w = (wins / total) * 100
  const d = (draws / total) * 100
  return (
    <div
      role="img"
      aria-label={`${wins} wins, ${draws} draws, ${losses} losses`}
      className="relative size-36 shrink-0 rounded-full print:[print-color-adjust:exact]"
      style={{ background: `conic-gradient(${WIN} 0 ${w}%, ${DRAW} ${w}% ${w + d}%, ${LOSS} ${w + d}% 100%)` }}
    >
      <div className="absolute inset-5 flex flex-col items-center justify-center rounded-full bg-[#FFFDF5]">
        <span className="font-display text-2xl font-extrabold">{pctText((wins / total) * 100)}</span>
        <span className="text-xs">won</span>
      </div>
    </div>
  )
}

/** Simple horizontal bars, no chart library needed. */
export function Bars({ rows, color = "#1D2A6E" }: { rows: { label: string; value: number; display?: string }[]; color?: string }) {
  const max = Math.max(...rows.map((r) => r.value), 1)
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate font-bold">{r.label}</span>
          <span className="h-3 rounded-full bg-black/10">
            <span className="block h-3 rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: color }} />
          </span>
          <span className="tabular-nums">{r.display ?? fmt(r.value)}</span>
        </li>
      ))}
    </ul>
  )
}

/** Column chart for 7 or 24 buckets. */
export function Columns({ values, labels, highlight, label }: { values: number[]; labels: string[]; highlight?: (i: number) => boolean; label: string }) {
  const max = Math.max(...values, 1)
  return (
    <figure>
      <div className="flex h-28 items-end gap-[3px]" role="img" aria-label={label}>
        {values.map((v, i) => (
          <div
            key={i}
            title={`${labels[i]}: ${v}`}
            className="flex-1 rounded-t-sm"
            style={{ height: `${(v / max) * 100}%`, minHeight: 2, background: highlight?.(i) ? "#1D2A6E" : "#1D2A6E66" }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-black/70" aria-hidden="true">
        {labels.length === 24 ? (
          <>
            <span>midnight</span>
            <span>6 am</span>
            <span>noon</span>
            <span>6 pm</span>
            <span>11 pm</span>
          </>
        ) : (
          labels.map((l) => <span key={l}>{l}</span>)
        )}
      </div>
    </figure>
  )
}

/** 365-day calendar: one square per day, darker for more games. */
export function Heatmap({ days, year }: { days: DailyActivity[]; year: number }) {
  const byDate = new Map(days.map((d) => [d.date, d.games]))
  const max = Math.max(...days.map((d) => d.games), 1)
  const start = new Date(Date.UTC(year, 0, 1))
  const offset = (start.getUTCDay() + 6) % 7 // Monday-first rows
  const cells: { date: string; games: number }[] = []
  for (let t = start.getTime(); new Date(t).getUTCFullYear() === year; t += 86400000) {
    const date = new Date(t).toISOString().slice(0, 10)
    cells.push({ date, games: byDate.get(date) ?? 0 })
  }
  const level = (g: number) => (g === 0 ? 0 : Math.min(4, Math.ceil((g / max) * 4)))
  const shades = ["#00000012", "#9FD8B9", "#4DB585", "#008751", "#004D2E"]
  const active = cells.filter((c) => c.games > 0).length

  return (
    <figure>
      <div className="overflow-x-auto pb-1">
        <div
          className="grid w-max grid-flow-col gap-[3px] print:[print-color-adjust:exact]"
          style={{ gridTemplateRows: "repeat(7, 11px)" }}
          role="img"
          aria-label={`Games per day in ${year}: ${active} active days`}
        >
          {Array.from({ length: offset }, (_, i) => (
            <span key={`pad-${i}`} />
          ))}
          {cells.map((c) => (
            <span
              key={c.date}
              title={`${formatDate(c.date, { day: "numeric", month: "short" })}: ${c.games} game${c.games === 1 ? "" : "s"}`}
              className="size-[11px] rounded-[2px]"
              style={{ background: shades[level(c.games)] }}
            />
          ))}
        </div>
      </div>
      <figcaption className="mt-2 flex items-center gap-2 text-xs">
        Less
        {shades.map((s) => (
          <span key={s} aria-hidden="true" className="size-[11px] rounded-[2px]" style={{ background: s }} />
        ))}
        More
      </figcaption>
    </figure>
  )
}

export function Table({ head, rows, caption }: { head: string[]; rows: ReactNode[][]; caption: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[28rem] border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b-2 border-black text-left">
            {head.map((h, i) => (
              <th key={h || i} scope="col" className={cn("py-2 pr-3 font-bold", i > 0 && "text-right")}>
                {h || <span className="sr-only">Name</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-black/10">
              {r.map((c, j) =>
                j === 0 ? (
                  <th key={j} scope="row" className="whitespace-nowrap py-2 pr-3 text-left font-bold">
                    {c}
                  </th>
                ) : (
                  <td key={j} className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function GameLink({ href, children }: { href?: string; children: ReactNode }) {
  if (!href) return <>{children}</>
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-bold underline underline-offset-4 hover:no-underline">
      {children}
    </a>
  )
}
