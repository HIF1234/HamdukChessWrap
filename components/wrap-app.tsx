"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useState, useEffect, useRef } from "react"
import { toast } from "sonner"
import { LandingHero } from "@/components/landing-hero"
import { UsernameInput } from "@/components/username-input"
import { FeaturesGrid } from "@/components/features-grid"
import dynamic from "next/dynamic"
import { StoryPlayer, type ShareState } from "@/components/wrap/story-player"
import { GenerationScreen } from "@/components/loading/generation-screen"
import { HamdukPromo } from "@/components/landing/hamduk-promo"
import { NoGames } from "@/components/no-games"
import { track } from "@/lib/analytics"
import type { EngineState } from "@/lib/review"

// The Year in Review (and recharts) only loads when someone opens it.
const YearReview = dynamic(() => import("@/components/review/year-review").then((m) => m.YearReview), {
  ssr: false,
  loading: () => <div className="min-h-screen bg-[#FFFDF5]" aria-busy="true" />,
})
import type { ChessWrapData, WrapConfig } from "@/lib/types"
import { generateChessWrap, withEngineAnalysis } from "@/lib/generate-wrap"
import { PlatformError, platformLabel, type FetchProgress } from "@/lib/platforms/shared"
import { isSharingEnabled, saveWrapWithRetry } from "@/lib/wrap-store"
import { WRAP_YEAR } from "@/lib/constants"
import { fetchCoachNote } from "@/lib/coach-note"
import { unlockAudio } from "@/lib/music"

/** Stockfish runs after the story is on screen; the save waits for it at most this long. */
const ENGINE_TIMEOUT_MS = 45_000

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([promise, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))])
}

const year = (config: WrapConfig) => config.year || WRAP_YEAR

type View = "landing" | "generating" | "story" | "review" | "no-games"

export function WrapApp() {
  const [view, setView] = useState<View>("landing")
  const [progress, setProgress] = useState<FetchProgress | null>(null)
  const [pending, setPending] = useState<WrapConfig | null>(null)
  const [wrapData, setWrapData] = useState<ChessWrapData | null>(null)
  const [shareId, setShareId] = useState<string | null>(null)
  const [shareState, setShareState] = useState<ShareState>("unavailable")
  const [error, setError] = useState<string | null>(null)
  const [engine, setEngine] = useState<EngineState>("idle")
  const run = useRef(0)
  const searchParams = useSearchParams()

  // Old share links (/?id=…) live on at /w/{id}.
  const legacyId = searchParams.get("id")
  useEffect(() => {
    if (!legacyId) return
    const review = searchParams.get("view") === "review" ? "/review" : ""
    window.location.replace(`/w/${encodeURIComponent(legacyId)}${review}${window.location.hash}`)
  }, [legacyId, searchParams])

  // Browser back/forward between the story and the review.
  useEffect(() => {
    const onPop = () => {
      const wantReview = window.location.pathname.endsWith("/review") || new URLSearchParams(window.location.search).get("view") === "review"
      setView((v) => (v === "story" && wantReview ? "review" : v === "review" && !wantReview ? "story" : v))
    }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])

  const reset = () => {
    run.current++
    setWrapData(null)
    setError(null)
    setShareId(null)
    setShareState("unavailable")
    setView("landing")
    window.history.pushState({}, "", "/")
  }

  const handleGenerateWrap = async (config: WrapConfig) => {
    const myRun = ++run.current
    setError(null)
    setProgress(null)
    setPending(config)
    setView("generating")
    const where = platformLabel(config.platform)
    const year = config.year || WRAP_YEAR

    let generated: Awaited<ReturnType<typeof generateChessWrap>>
    try {
      generated = await generateChessWrap(config, (p) => myRun === run.current && setProgress(p))
    } catch (err) {
      if (myRun !== run.current) return
      console.error("Failed to generate wrap:", err)
      const code = err instanceof PlatformError ? err.code : null
      if (code === "not-found" && config.platform === "hamduk") {
        setError(`No Hamduk Chess player called "${config.username}". Check the spelling or create a free account.`)
      } else if (code === "no-games") {
        // The account exists but has no games this year: point them at their first game.
        setView("no-games")
        return
      } else if (code === "not-found") {
        setError(`We couldn't find a ${where} account called "${config.username}". Check the spelling and try again.`)
      } else if (code === "rate-limited") {
        setError(`${where} is busy right now. Please try again in a minute.`)
      } else {
        setError("Something went wrong while building your wrap. Please try again.")
      }
      setView("landing")
      return
    }
    if (myRun !== run.current) return

    // Show the story now. Stockfish and the save run behind it; neither can hide the wrap.
    track("wrap_generated", { platform: config.platform })
    setWrapData(generated.data)
    setView("story")
    setShareState(isSharingEnabled() ? "saving" : "unavailable")
    setEngine("running")

    // The coach's note and Stockfish run side by side, behind the story.
    const mode = config.narrationMode === "roast" ? "roast" : "coach"
    const note = fetchCoachNote(generated.data, { mode, language: config.language }).then((coachNote) => {
      if (coachNote && myRun === run.current) setWrapData((d) => (d ? { ...d, coachNote } : d))
      return coachNote
    })
    const engined = await withTimeout(
      withEngineAnalysis(generated.data, generated.games).catch(() => generated.data),
      ENGINE_TIMEOUT_MS,
      generated.data,
    )
    const coachNote = await note
    if (myRun !== run.current) return
    const full = coachNote ? { ...engined, coachNote } : engined
    setEngine("done")
    setWrapData(full)

    if (!isSharingEnabled()) return
    try {
      const id = await saveWrapWithRetry(full.player.username, config.platform, config.narrationMode || "coach", full)
      if (myRun !== run.current) return
      setShareId(id)
      setShareState("ready")
      // The address bar now holds the shareable link; a refresh opens the saved wrap.
      const inReview = window.location.pathname.endsWith("/review") || new URLSearchParams(window.location.search).get("view") === "review"
      window.history.replaceState({}, "", `/w/${id}${inReview ? "/review" : ""}${window.location.hash}`)
    } catch (saveError) {
      if (myRun !== run.current) return
      console.error("Failed to save wrap:", saveError)
      setShareState("unavailable")
      toast.error("We couldn't save a share link, but your wrap is all here. You can still download your card.")
    }
  }

  if (view === "no-games" && pending) {
    return <NoGames username={pending.username} platform={pending.platform} year={year(pending)} onBack={() => setView("landing")} />
  }

  if (view === "generating" && pending) {
    return <GenerationScreen username={pending.username} platform={platformLabel(pending.platform)} progress={progress} />
  }

  if (view === "story" && wrapData) {
    return (
      <StoryPlayer
        data={wrapData}
        shareId={shareId}
        shareState={shareState}
        onClose={reset}
        onOpenReview={() => {
          track("review_opened", { demo: false })
          window.history.pushState({}, "", shareId ? `/w/${shareId}/review` : "/?view=review")
          setView("review")
        }}
      />
    )
  }

  if (view === "review" && wrapData) {
    return (
      <YearReview
        data={wrapData}
        shareId={shareId}
        engine={engine}
        onBack={() => {
          window.history.pushState({}, "", shareId ? `/w/${shareId}` : "/")
          setView("story")
        }}
      />
    )
  }

  return (
    <main className="min-h-screen bg-background text-foreground overflow-x-hidden">
      <div className="container mx-auto px-4 py-12 md:py-24 space-y-24">
        <section className="flex flex-col items-center text-center space-y-8 max-w-4xl mx-auto">
          <LandingHero />
          <UsernameInput onGenerate={handleGenerateWrap} isLoading={Boolean(legacyId)} initial={pending} />
          <Link href="/w/demo" onClick={unlockAudio} className="text-base font-bold text-primary underline underline-offset-4 hover:no-underline">
            See a sample wrap
          </Link>

          {error && (
            <div className="w-full max-w-lg p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive">
              <p className="text-sm font-medium">{error}</p>
            </div>
          )}
        </section>

        <section id="features" className="space-y-12">
          <div className="text-center space-y-4">
            <h2 className="text-3xl md:text-5xl font-bold tracking-tight bg-linear-to-r bg-clip-text text-transparent from-primary to-accent">
              Master Your Game
            </h2>
            <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
              Real numbers from every game you played this year, with coach notes on what to work on next.
            </p>
          </div>
          <FeaturesGrid />
        </section>

        <HamdukPromo />

      </div>

      <footer className="border-t border-border/40 py-12 bg-card/50">
        <div className="container mx-auto px-4 text-center space-y-4 text-muted-foreground">
          <div className="flex flex-col items-center gap-2 mb-4">
            <p className="text-xs font-bold uppercase tracking-widest text-primary/60">A Subsidiary of</p>
            <a
              href="https://chess.hamduk.com.ng/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-2xl font-black italic hover:text-primary transition-colors"
            >
              HAMDUKCHESS
            </a>
          </div>
          <p>© 2026 Hamduk Chess Wrap. All rights reserved.</p>
          <div className="flex justify-center gap-6 text-sm">
            <a href="/privacy" className="hover:text-primary transition-colors">
              Privacy Policy
            </a>
            <a href="/terms" className="hover:text-primary transition-colors">
              Terms of Service
            </a>
            <a href="https://chess.hamduk.com.ng/contact" className="hover:text-primary transition-colors">
              Contact Us
            </a>
          </div>
        </div>
      </footer>
    </main>
  )
}
