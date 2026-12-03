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
import { getWrapById, isSharingEnabled, saveWrapWithRetry } from "@/lib/wrap-store"
import { WRAP_YEAR } from "@/lib/constants"

/** Stockfish runs after the story is on screen; the save waits for it at most this long. */
const ENGINE_TIMEOUT_MS = 45_000

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([promise, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))])
}

type View = "landing" | "generating" | "story" | "review"

export function WrapApp() {
  const [view, setView] = useState<View>("landing")
  const [progress, setProgress] = useState<FetchProgress | null>(null)
  const [pending, setPending] = useState<WrapConfig | null>(null)
  const [wrapData, setWrapData] = useState<ChessWrapData | null>(null)
  const [shareId, setShareId] = useState<string | null>(null)
  const [shareState, setShareState] = useState<ShareState>("unavailable")
  const [error, setError] = useState<string | null>(null)
  const [loadingShared, setLoadingShared] = useState(false)
  const [engine, setEngine] = useState<EngineState>("idle")
  const run = useRef(0)
  const searchParams = useSearchParams()

  useEffect(() => {
    const id = searchParams.get("id")
    if (!id || id === shareId) return
    setLoadingShared(true)
    getWrapById(id).then((wrap) => {
      if (wrap) {
        setWrapData(wrap.data)
        setShareId(id)
        setShareState("ready")
        setEngine("done")
        // ?view=review opens the Year in Review directly (with #chapter deep links).
        setView(searchParams.get("view") === "review" ? "review" : "story")
      } else {
        setError("Wrap not found. The link may be invalid or expired.")
      }
      setLoadingShared(false)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  // Browser back/forward between the story and the review.
  useEffect(() => {
    if (!wrapData) return
    const wantReview = searchParams.get("view") === "review"
    if (wantReview && view === "story") setView("review")
    else if (!wantReview && view === "review") setView("story")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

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
      } else if (code === "no-games" && config.platform === "hamduk") {
        setError(`"${config.username}" hasn't finished a game on Hamduk Chess yet. Play one and come back!`)
      } else if (code === "not-found") {
        setError(`We couldn't find a ${where} account called "${config.username}". Check the spelling and try again.`)
      } else if (code === "no-games") {
        setError(`No games found for "${config.username}" on ${where} in ${year}. Play a few and come back!`)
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

    const full = await withTimeout(
      withEngineAnalysis(generated.data, generated.games).catch(() => generated.data),
      ENGINE_TIMEOUT_MS,
      generated.data,
    )
    if (myRun !== run.current) return
    setEngine("done")
    if (full !== generated.data) setWrapData(full)

    if (!isSharingEnabled()) return
    try {
      const id = await saveWrapWithRetry(full.player.username, config.platform, config.narrationMode || "coach", full)
      if (myRun !== run.current) return
      setShareId(id)
      setShareState("ready")
      const url = new URL(window.location.href)
      url.searchParams.set("id", id)
      window.history.replaceState({}, "", url)
    } catch (saveError) {
      if (myRun !== run.current) return
      console.error("Failed to save wrap:", saveError)
      setShareState("unavailable")
      toast.error("We couldn't save a share link, but your wrap is all here. You can still download your card.")
    }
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
          const url = new URL(window.location.href)
          url.searchParams.set("view", "review")
          window.history.pushState({}, "", url)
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
          const url = new URL(window.location.href)
          url.searchParams.delete("view")
          url.hash = ""
          window.history.pushState({}, "", url)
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
          <UsernameInput onGenerate={handleGenerateWrap} isLoading={loadingShared} initial={pending} />
          <Link href="/w/demo" className="text-base font-bold text-primary underline underline-offset-4 hover:no-underline">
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
