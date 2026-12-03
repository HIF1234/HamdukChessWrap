"use client"

import { useEffect, useMemo, useState } from "react"
import { ArrowLeft, Printer, Share2 } from "lucide-react"
import type { ChessWrapData } from "@/lib/types"
import { reviewChapters, formatDate, personaFor, type EngineState } from "@/lib/review"
import { platformName } from "@/lib/cards"
import { shareWrap } from "@/lib/share"
import { track } from "@/lib/analytics"
import { CHAPTER_BODY, Note } from "./chapters"

// Chapter accent bars: the Lagos palette, one colour per chapter.
const ACCENTS = ["#FFC20E", "#1D2A6E", "#008751", "#9E1B4F", "#E4572E"]

interface YearReviewProps {
  data: ChessWrapData
  shareId: string | null
  engine?: EngineState
  onBack: () => void
}

/**
 * Year in Review (plan §3.2): one long page, a chapter index, deep links
 * (#openings), and a print stylesheet so "Save as PDF" gives coaches and
 * schools a clean report.
 */
export function YearReview({ data, shareId, engine = "done", onBack }: YearReviewProps) {
  const chapters = useMemo(() => reviewChapters(data, engine), [data, engine])
  const [active, setActive] = useState<string>(chapters[0].id)
  const p = data.player
  const persona = personaFor(data)

  // Deep link: /…#openings scrolls to the chapter once it's rendered.
  useEffect(() => {
    const id = window.location.hash.slice(1)
    if (id) document.getElementById(id)?.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [])

  // Highlight the chapter being read in the index.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]) setActive(visible[0].target.id)
      },
      { rootMargin: "-20% 0px -70% 0px" },
    )
    chapters.forEach((c) => {
      const el = document.getElementById(c.id)
      if (el) observer.observe(el)
    })
    return () => observer.disconnect()
  }, [chapters])

  const go = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
    history.replaceState(null, "", `#${id}`)
  }

  const meta = [
    platformName(data),
    p.country && !data.isDemo ? p.country : null,
    p.title ?? null,
    p.accountAge ? `member for ${p.accountAge.replace("y", " years").replace("m", " months").replace(/^0 years /, "")}` : null,
  ].filter(Boolean)

  return (
    <div className="min-h-screen bg-[#FFFDF5] text-[#111111] print:bg-white">
      <header className="sticky top-0 z-30 border-b-2 border-black bg-[#FFFDF5]/95 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2">
          <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 font-bold hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-black">
            <ArrowLeft className="size-4" /> Back<span className="hidden sm:inline">&nbsp;to the Wrap</span>
          </button>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={async () => {
                const method = await shareWrap(data, shareId)
                if (method) track("wrap_shared", { method, demo: Boolean(data.isDemo) })
              }}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-black px-4 font-bold hover:bg-black/5"
            >
              <Share2 className="size-4" aria-hidden="true" /> Share
            </button>
            <button type="button" onClick={() => window.print()} aria-label="Save as PDF" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-black px-4 font-bold text-[#FFFDF5]">
              <Printer className="size-4" aria-hidden="true" />
              <span className="sm:hidden">PDF</span>
              <span className="hidden sm:inline">Save as PDF</span>
            </button>
          </div>
        </div>
        {/* Mobile chapter chips */}
        <nav aria-label="Chapters" className="border-t border-black/10 lg:hidden">
          <ul className="flex gap-2 overflow-x-auto px-4 py-2">
            {chapters.map((c) => (
              <li key={c.id} className="shrink-0">
                <a
                  href={`#${c.id}`}
                  onClick={(e) => {
                    e.preventDefault()
                    go(c.id)
                  }}
                  aria-current={active === c.id ? "true" : undefined}
                  className="inline-flex min-h-9 items-center rounded-full border-2 border-black px-3 text-sm font-bold aria-[current]:bg-black aria-[current]:text-[#FFFDF5]"
                >
                  {c.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <div className="mx-auto max-w-6xl px-4 pb-24 pt-8 lg:grid lg:grid-cols-[13rem_1fr] lg:gap-12">
        <nav aria-label="Chapters" className="hidden lg:block print:hidden">
          <ol className="sticky top-24 space-y-1">
            {chapters.map((c) => (
              <li key={c.id}>
                <a
                  href={`#${c.id}`}
                  onClick={(e) => {
                    e.preventDefault()
                    go(c.id)
                  }}
                  aria-current={active === c.id ? "true" : undefined}
                  className="block rounded-lg px-3 py-1.5 text-sm font-bold hover:bg-black/5 aria-[current]:bg-black aria-[current]:text-[#FFFDF5]"
                >
                  {c.title}
                  {c.status === "empty" && <span className="sr-only"> (no data)</span>}
                  {c.status === "empty" && <span aria-hidden="true" className="ml-1 font-normal opacity-60">·</span>}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <main>
          <div className="border-b-4 border-black pb-8">
            <p className="text-base font-bold">
              Hamduk Chess Wrap {data.year} · Year in Review{data.isDemo ? " · Sample" : ""}
            </p>
            <h1 className="font-display mt-2 break-words text-5xl font-extrabold leading-none md:text-7xl" style={{ fontStretch: "115%" }}>
              {p.username}
            </h1>
            <p className="mt-3 text-lg">
              <span className="font-bold">{persona.name}</span>
              {meta.length ? ` · ${meta.join(" · ")}` : ""}
            </p>
            {data.dateRange && p.totalGames > 0 && (
              <p className="mt-1 text-sm text-black/70">
                Games from {formatDate(data.dateRange.start, { day: "numeric", month: "long" })} to {formatDate(data.dateRange.end, { day: "numeric", month: "long", year: "numeric" })}
                {data.coverage.capped ? `. ${data.coverage.note ?? "Only your most recent games were included."}` : "."}
              </p>
            )}
          </div>

          {chapters.map((c, i) => {
            const Body = CHAPTER_BODY[c.id]
            return (
              <section key={c.id} id={c.id} aria-labelledby={`${c.id}-title`} className="scroll-mt-32 border-b border-black/15 py-12 print:py-6">
                <div className="mb-6 flex items-center gap-3">
                  <span aria-hidden="true" className="h-8 w-2 rounded-full print:[print-color-adjust:exact]" style={{ background: ACCENTS[i % ACCENTS.length] }} />
                  <h2 id={`${c.id}-title`} className="font-display text-3xl font-extrabold md:text-4xl" style={{ fontStretch: "105%" }}>
                    {c.title}
                  </h2>
                </div>
                {c.note && <div className="mb-6">{c.status === "empty" ? <Note>{c.note}</Note> : <p className="text-sm font-bold text-black/70">{c.note}</p>}</div>}
                {c.status !== "empty" && <Body data={data} />}
              </section>
            )
          })}

          <footer className="pt-10 text-sm text-black/70">
            Made with Hamduk Chess Wrap · wrap.chess.hamduk.com.ng{data.isDemo ? " · Sample data: not a real player." : ""}
          </footer>
        </main>
      </div>
    </div>
  )
}
