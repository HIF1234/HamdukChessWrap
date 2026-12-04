"use client"

import { useSearchParams } from "next/navigation"
import { useState, useEffect, useRef } from "react"
import { toast } from "sonner"
import { LandingHero } from "@/components/landing-hero"
import { UsernameInput } from "@/components/username-input"
import { FeaturesGrid } from "@/components/features-grid"
import dynamic from "next/dynamic"
import type { ShareState } from "@/components/wrap/story-player"
import { HamdukPromo } from "@/components/landing/hamduk-promo"
import { track } from "@/lib/analytics"
import type { EngineState } from "@/lib/review"

// Only the landing loads up front (plan §6 budget); the rest arrives when it's needed.
// The story player starts loading as soon as someone taps "Wrap it", while their games are fetched.
const loadStory = () => import("@/components/wrap/story-player").then((m) => m.StoryPlayer)
const StoryPlayer = dynamic(loadStory, { ssr: false, loading: () => <div className="fixed inset-0 bg-[#FFC20E]" aria-busy="true" /> })
const GenerationScreen = dynamic(() => import("@/components/loading/generation-screen").then((m) => m.GenerationScreen), {
  ssr: false,
  loading: () => <div className="fixed inset-0 bg-[#FFC20E]" aria-busy="true" />,
})
const NoGames = dynamic(() => import("@/components/no-games").then((m) => m.NoGames), { ssr: false })
const LivePreview = dynamic(() => import("@/components/landing/live-preview").then((m) => m.LivePreview), {
  ssr: false,
  loading: () => <PreviewPlaceholder />,
})
function PreviewPlaceholder() {
  return <div className="mx-auto h-[595px] w-[252px] rounded-[2.25rem] border-[6px] border-black bg-[#1D2A6E] md:h-[721px] md:w-[312px]" aria-hidden="true" />
}

// The Year in Review (and recharts) only loads when someone opens it.
const YearReview = dynamic(() => import("@/components/review/year-review").then((m) => m.YearReview), {
  ssr: false,
  loading: () => <div className="min-h-screen bg-[#FFFDF5]" aria-busy="true" />,
})
import type { ChessWrapData, WrapConfig } from "@/lib/types"
import { PlatformError, platformLabel, type FetchProgress } from "@/lib/platforms/shared"
import { WRAP_YEAR } from "@/lib/constants"

/** Stockfish runs after the story is on screen; the save waits for it at most this long. */
const ENGINE_TIMEOUT_MS = 45_000

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([promise, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))])
}

const year = (config: WrapConfig) => config.year || WRAP_YEAR

/** The preview's code (framer-motion, card views) waits until the landing has loaded. */
function DeferredPreview() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const go = () => setTimeout(() => setReady(true), 300)
    if (document.readyState === "complete") {
      const t = go()
      return () => clearTimeout(t)
    }
    window.addEventListener("load", go, { once: true })
    return () => window.removeEventListener("load", go)
  }, [])
  return ready ? <LivePreview /> : <PreviewPlaceholder />
}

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
    void loadStory()
    const where = platformLabel(config.platform)
    const year = config.year || WRAP_YEAR

    // Fetching, analysis and saving load only once someone asks for a wrap.
    const [{ generateChessWrap, withEngineAnalysis }, { isSharingEnabled, saveWrapWithRetry }, { fetchCoachNote }] = await Promise.all([
      import("@/lib/generate-wrap"),
      import("@/lib/wrap-store"),
      import("@/lib/coach-note"),
    ])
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
    // The chosen language travels with the wrap, so a shared link reads the same.
    generated.data.language = config.language ?? "english"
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
      import("@/lib/mine").then((m) => m.rememberMine(id))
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
    <main className="min-h-screen overflow-x-hidden bg-background text-foreground">
      <section className="bg-[#FFC20E] text-black">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-12 md:grid-cols-[1fr_auto] md:py-20">
          <div className="space-y-8">
            <LandingHero />
            <div className="rounded-3xl bg-black p-4 text-white md:p-5">
              <UsernameInput onGenerate={handleGenerateWrap} isLoading={Boolean(legacyId)} initial={pending} />
            </div>
            {error && (
              <p role="alert" className="rounded-2xl border-2 border-black bg-white p-4 text-base font-bold">
                {error}
              </p>
            )}
          </div>
          <DeferredPreview />
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-16 px-5 py-16">
        <section aria-labelledby="whats-in" className="space-y-6">
          <h2 id="whats-in" className="font-display text-4xl font-extrabold md:text-5xl">
            What&apos;s in your wrap
          </h2>
          <FeaturesGrid />
        </section>

        <HamdukPromo />
      </div>

      <footer className="border-t border-border/40 py-12 bg-card/50">
        <div className="container mx-auto px-4 text-center space-y-4 text-muted-foreground">
          <p className="text-sm">
            A{" "}
            <a href="https://chess.hamduk.com.ng/" target="_blank" rel="noopener noreferrer" className="font-bold underline underline-offset-4 hover:text-primary">
              Hamduk Chess
            </a>{" "}
            project
          </p>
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
