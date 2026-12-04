"use client"

import { createContext, useContext, type CSSProperties } from "react"
import type { CardTheme } from "@/lib/cards"

/**
 * Background art for the story cards: original patterns in the Lagos palette,
 * inspired by adire cloth, kente stripes and the chessboard. Each moves slowly;
 * nothing moves when the phone asks for reduced motion (see globals.css).
 */
export type Motif = "rings" | "fan" | "bars" | "kente" | "dots"

export const MotifContext = createContext<Motif | undefined>(undefined)
export const useMotif = () => useContext(MotifContext)

const abs: CSSProperties = { position: "absolute", pointerEvents: "none" }

function Rings({ color }: { color: string }) {
  return (
    <>
      {[
        { top: 90, right: -200, size: 340 },
        { bottom: -170, left: -170, size: 320 },
      ].map((p, k) => (
        <svg key={k} aria-hidden="true" viewBox="0 0 200 200" className="wrap-spin-slow" style={{ ...abs, ...p, width: p.size, height: p.size, opacity: 0.55 }}>
          {[96, 82, 68, 54, 40, 26].map((r, i) => (
            <circle key={r} cx="100" cy="100" r={r} fill="none" stroke={color} strokeWidth={i % 2 ? 3 : 6} strokeDasharray={i % 2 ? "2 7" : undefined} />
          ))}
        </svg>
      ))}
    </>
  )
}

function Fan({ color, fg }: { color: string; fg: string }) {
  const plates = [0, 1, 2, 3, 4, 5]
  return (
    <>
      {[
        { top: 150, right: -170, rot: 0 },
        { bottom: -60, left: -110, rot: 180 },
      ].map((p, k) => (
        <div key={k} aria-hidden="true" className="wrap-sway" style={{ ...abs, top: p.top, right: p.right, bottom: p.bottom, left: p.left, width: 250, height: 170, transform: `rotate(${p.rot}deg)` }}>
          {plates.map((i) => (
            <div
              key={i}
              style={{
                ...abs,
                inset: 0,
                borderRadius: 18,
                transformOrigin: "100% 0%",
                transform: `rotate(${-10 + i * 8}deg)`,
                opacity: 0.12 + i * 0.05,
                backgroundColor: color,
                backgroundImage: `conic-gradient(${fg}33 25%, transparent 0 50%, ${fg}33 0 75%, transparent 0)`,
                backgroundSize: "28px 28px",
                boxShadow: "0 6px 18px rgba(0,0,0,0.25)",
              }}
            />
          ))}
        </div>
      ))}
    </>
  )
}

function Bars({ color }: { color: string }) {
  const heights = [62, 38, 84, 50, 96, 44, 72, 30, 88, 56, 40, 78, 52, 66]
  const row = (bottom: boolean) => (
    <div aria-hidden="true" style={{ ...abs, left: 0, right: 0, [bottom ? "bottom" : "top"]: 0, height: 110, display: "flex", gap: 6, alignItems: bottom ? "flex-end" : "flex-start", padding: "0 6px", opacity: 0.6 }}>
      {heights.map((h, i) => {
        const height = bottom ? h : 100 - h * 0.6
        return (
          <span
            key={i}
            className="wrap-eq"
            style={{ flex: 1, height: `${height}%`, borderRadius: 999, background: `linear-gradient(${bottom ? "0deg" : "180deg"}, ${color}, ${color}00)`, animationDelay: `${(i % 7) * -0.35}s`, transformOrigin: bottom ? "bottom" : "top" }}
          />
        )
      })}
    </div>
  )
  return row(true)
}

function Kente({ color, fg }: { color: string; fg: string }) {
  const band = (top: boolean) => (
    <div
      aria-hidden="true"
      className="wrap-slide"
      style={{
        ...abs,
        left: -40,
        right: -40,
        [top ? "top" : "bottom"]: top ? -30 : -40,
        height: 120,
        transform: `rotate(${top ? -8 : -8}deg)`,
        opacity: 0.35,
        backgroundImage: `repeating-linear-gradient(90deg, ${color} 0 22px, #FFC20E 22px 30px, ${fg}55 30px 34px, #008751 34px 52px, ${color} 52px 60px, #E4572E 60px 70px)`,
        backgroundSize: "140px 100%",
      }}
    />
  )
  return band(false)
}

function Dots({ color }: { color: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 200" className="wrap-spin-slow" style={{ ...abs, top: 60, right: -190, width: 360, height: 360, opacity: 0.4 }}>
      {Array.from({ length: 6 }, (_, ring) =>
        Array.from({ length: 8 + ring * 6 }, (_, i) => {
          const r = 18 + ring * 15
          const a = (i / (8 + ring * 6)) * Math.PI * 2
          return <circle key={`${ring}-${i}`} cx={100 + Math.cos(a) * r} cy={100 + Math.sin(a) * r} r={ring % 2 ? 2.2 : 3.4} fill={color} />
        }),
      )}
    </svg>
  )
}

export function Decor({ motif, theme }: { motif?: Motif; theme: CardTheme }) {
  const glow = (
    <div
      aria-hidden="true"
      style={{ ...abs, inset: 0, background: `radial-gradient(120% 70% at 85% 0%, ${theme.accent}33, transparent 60%), radial-gradient(90% 60% at 0% 100%, ${theme.accent}22, transparent 60%)` }}
    />
  )
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {glow}
      {motif === "rings" && <Rings color={theme.accent} />}
      {motif === "fan" && <Fan color={theme.accent} fg={theme.fg} />}
      {motif === "bars" && <Bars color={theme.accent} />}
      {motif === "kente" && <Kente color={theme.accent} fg={theme.fg} />}
      {motif === "dots" && <Dots color={theme.accent} />}
    </div>
  )
}
