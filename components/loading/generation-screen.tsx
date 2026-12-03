"use client"

import { motion, useReducedMotion } from "framer-motion"
import type { FetchProgress } from "@/lib/platforms/shared"

const STEPS: { stage: FetchProgress["stage"]; label: string }[] = [
  { stage: "profile", label: "Finding your profile" },
  { stage: "games", label: "Fetching your games" },
  { stage: "building", label: "Reading every move" },
]
const ORDER: FetchProgress["stage"][] = ["profile", "games", "building", "analysing"]

function detail(p: FetchProgress | null): string {
  if (!p) return "Starting…"
  const n = p.gamesSoFar.toLocaleString("en-US")
  switch (p.stage) {
    case "profile":
      return "Looking you up…"
    case "games":
      return p.label ? `${p.label}: ${n} games so far` : `${n} games so far`
    case "building":
      return p.total ? `${n} of ${p.total.toLocaleString("en-US")} games` : `${n} games`
    case "analysing":
      return "Almost there…"
  }
}

/**
 * Loading screen driven only by real progress from the fetch and the build
 * (plan §3.1): no fake percentages. The bar only fills in the build step,
 * where the total is known.
 */
export function GenerationScreen({ username, platform, progress }: { username: string; platform: string; progress: FetchProgress | null }) {
  const reduce = useReducedMotion()
  const current = progress ? ORDER.indexOf(progress.stage) : 0
  const fraction = progress?.stage === "building" && progress.total ? progress.gamesSoFar / progress.total : null

  return (
    <main className="fixed inset-0 z-50 flex flex-col justify-center bg-[#FFC20E] px-6 text-black">
      <div className="mx-auto w-full max-w-md">
        <p className="text-lg font-bold">Hamduk Chess Wrap</p>
        <h1 className="font-display mt-2 break-words text-5xl font-extrabold leading-none" style={{ fontStretch: "115%" }}>
          {username}
        </h1>
        <p className="mt-1 text-base">on {platform}</p>

        <ol className="mt-10 space-y-4" aria-live="polite">
          {STEPS.map((step, i) => {
            const state = i < current ? "done" : i === current ? "active" : "todo"
            return (
              <li key={step.stage} className="flex items-start gap-3" aria-current={state === "active" ? "step" : undefined}>
                <span
                  aria-hidden="true"
                  className="mt-1 flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-black text-sm font-bold"
                  style={{ background: state === "done" ? "#000" : "transparent", color: state === "done" ? "#FFC20E" : "#000" }}
                >
                  {state === "done" ? "✓" : i + 1}
                </span>
                <div className={state === "todo" ? "opacity-60" : undefined}>
                  <p className="text-xl font-bold">{step.label}</p>
                  {state === "active" && <p className="text-base">{detail(progress)}</p>}
                  <span className="sr-only">{state === "done" ? "done" : state === "active" ? "in progress" : "waiting"}</span>
                </div>
              </li>
            )
          })}
        </ol>

        <div className="mt-10 h-3 w-full overflow-hidden rounded-full bg-black/15" aria-hidden="true">
          {fraction !== null ? (
            <div className="h-full rounded-full bg-black transition-[width] duration-200" style={{ width: `${Math.max(4, fraction * 100)}%` }} />
          ) : (
            <motion.div
              className="h-full w-1/3 rounded-full bg-black"
              animate={reduce ? { opacity: [0.4, 1, 0.4] } : { x: ["-100%", "300%"] }}
              transition={{ duration: reduce ? 2 : 1.4, repeat: Infinity, ease: "easeInOut" }}
            />
          )}
        </div>
        <p className="mt-4 text-sm">Big years take longer. Keep this tab open.</p>
      </div>
    </main>
  )
}
