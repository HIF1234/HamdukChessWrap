"use client"

import { useMemo, useState } from "react"
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import type { ChessWrapData, TimeControl } from "@/lib/types"
import { formatDate, tcName } from "@/lib/review"

// Review colours (light page): each pairing passes WCAG AA on #FFFDF5.
export const INK = "#111111"
export const WIN = "#007A49" // Naija green, darkened for text contrast
export const DRAW = "#6B6B6B"
export const LOSS = "#B3261E"
export const ACCENT = "#1D2A6E" // Adire indigo

/** Rating over the year, one time control at a time (plan §3.2). */
export function RatingChart({ data }: { data: ChessWrapData }) {
  const tcs = data.ratingByTimeControl.filter((r) => r.games > 0).map((r) => r.timeControl)
  const [tc, setTc] = useState<TimeControl>(data.mainTimeControl && tcs.includes(data.mainTimeControl) ? data.mainTimeControl : tcs[0])
  const points = useMemo(
    () =>
      data.ratingProgression
        .filter((p) => p.timeControl === tc)
        .map((p) => ({ t: new Date(p.date).getTime(), rating: p.rating })),
    [data.ratingProgression, tc],
  )
  // One tick on the 1st of each month the line covers.
  const ticks = useMemo(() => {
    if (!points.length) return []
    const first = new Date(points[0].t)
    const last = points[points.length - 1].t
    const out: number[] = []
    for (let m = first.getUTCMonth() + 1; ; m++) {
      const t = Date.UTC(first.getUTCFullYear(), m, 1)
      if (t > last) break
      out.push(t)
    }
    return out
  }, [points])
  if (!tcs.length) return null

  return (
    <figure>
      {tcs.length > 1 && (
        <div role="tablist" aria-label="Time control" className="mb-3 flex flex-wrap gap-2 print:hidden">
          {tcs.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={t === tc}
              onClick={() => setTc(t)}
              className="min-h-10 rounded-full border-2 border-black px-4 text-sm font-bold aria-selected:bg-black aria-selected:text-[#FFFDF5]"
            >
              {tcName(data, t)}
            </button>
          ))}
        </div>
      )}
      <div className="h-64 w-full" role="img" aria-label={`${tcName(data, tc)} rating over ${data.year}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid stroke="#00000014" vertical={false} />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              ticks={ticks}
              interval="preserveStartEnd"
              tickFormatter={(t) => formatDate(new Date(t), { month: "short" })}
              tick={{ fontSize: 12, fill: INK }}
              stroke="#00000040"
            />
            <YAxis domain={["dataMin - 20", "dataMax + 20"]} tick={{ fontSize: 12, fill: INK }} stroke="#00000040" width={48} allowDecimals={false} />
            <Tooltip
              labelFormatter={(t) => formatDate(new Date(Number(t)), { day: "numeric", month: "long" })}
              formatter={(v) => [v, "Rating"]}
              contentStyle={{ borderRadius: 12, border: "2px solid #000" }}
            />
            <Line type="monotone" dataKey="rating" stroke={ACCENT} strokeWidth={2.5} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-1 text-sm text-black/70">{tcName(data, tc)} rating, game by game.</figcaption>
    </figure>
  )
}

/** Games per month, stacked wins / draws / losses. */
export function MonthlyChart({ data }: { data: ChessWrapData }) {
  const rows = data.monthlyActivity.filter((m) => m.games > 0)
  if (!rows.length) return null
  return (
    <figure>
      <div className="h-56 w-full" role="img" aria-label="Games per month: wins, draws and losses">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data.monthlyActivity} margin={{ top: 8, right: 0, bottom: 0, left: -16 }}>
            <CartesianGrid stroke="#00000014" vertical={false} />
            <XAxis dataKey="month" tick={{ fontSize: 12, fill: INK }} stroke="#00000040" interval={0} tickFormatter={(m: string) => m.slice(0, 1)} />
            <YAxis tick={{ fontSize: 12, fill: INK }} stroke="#00000040" allowDecimals={false} />
            <Tooltip contentStyle={{ borderRadius: 12, border: "2px solid #000" }} />
            <Bar dataKey="wins" name="Wins" stackId="g" fill={WIN} isAnimationActive={false} />
            <Bar dataKey="draws" name="Draws" stackId="g" fill={DRAW} isAnimationActive={false} />
            <Bar dataKey="losses" name="Losses" stackId="g" fill={LOSS} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-1 flex gap-4 text-sm">
        <Legend color={WIN} label="Wins" />
        <Legend color={DRAW} label="Draws" />
        <Legend color={LOSS} label="Losses" />
      </figcaption>
    </figure>
  )
}

export function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="inline-block size-3 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  )
}
