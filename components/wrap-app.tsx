"use client"

import { useSearchParams } from "next/navigation"
import { useState, useEffect } from "react"
import { toast } from "sonner"
import { LandingHero } from "@/components/landing-hero"
import { UsernameInput } from "@/components/username-input"
import { FeaturesGrid } from "@/components/features-grid"
import { WrapPreview } from "@/components/wrap-preview"
import type { ChessWrapData, WrapConfig } from "@/lib/types"
import { generateChessWrap, withEngineAnalysis } from "@/lib/generate-wrap"
import { PlatformError, platformLabel, type FetchProgress } from "@/lib/platforms/shared"
import { getWrapById, isSharingEnabled, saveWrapWithRetry } from "@/lib/wrap-store"
import { WRAP_YEAR } from "@/lib/constants"

function progressText(p: FetchProgress): string {
  switch (p.stage) {
    case "profile":
      return "Finding your profile…"
    case "games":
      return p.label
        ? `Fetching ${p.label}… ${p.gamesSoFar.toLocaleString()} games so far`
        : `Fetching games… ${p.gamesSoFar.toLocaleString()} so far`
    case "building":
      return `Reading ${p.gamesSoFar.toLocaleString()} games…`
    case "analysing":
      return "Checking a sample of your games with Stockfish…"
  }
}

export function WrapApp() {
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [wrapData, setWrapData] = useState<ChessWrapData | null>(null)
  const [shareId, setShareId] = useState<string | null>(null)
  const [wrapMode, setWrapMode] = useState<"simple" | "comprehensive">("simple")
  const [error, setError] = useState<string | null>(null)
  const searchParams = useSearchParams()

  useEffect(() => {
    const id = searchParams.get("id")
    if (!id) return
    setLoading(true)
    getWrapById(id).then((wrap) => {
      if (wrap) {
        setWrapData(wrap.data)
        setShareId(id)
      } else {
        setError("Wrap not found. The link may be invalid or expired.")
      }
      setLoading(false)
    })
  }, [searchParams])

  const handleGenerateWrap = async (config: WrapConfig) => {
    setLoading(true)
    setError(null)
    setProgress(null)
    const where = platformLabel(config.platform)
    const year = config.year || WRAP_YEAR

    let data: ChessWrapData
    try {
      const generated = await generateChessWrap(config, (p) => setProgress(progressText(p)))
      setProgress(progressText({ stage: "analysing", gamesSoFar: generated.games.length }))
      data = await withEngineAnalysis(generated.data, generated.games).catch(() => generated.data)
    } catch (err) {
      console.error("Failed to generate wrap:", err)
      const code = err instanceof PlatformError ? err.code : null
      if (code === "not-found") {
        setError(`We couldn't find a ${where} account called "${config.username}". Check the spelling and try again.`)
      } else if (code === "no-games") {
        setError(`No games found for "${config.username}" on ${where} in ${year}. Play a few and come back!`)
      } else if (code === "rate-limited") {
        setError(`${where} is busy right now. Please try again in a minute.`)
      } else {
        setError("Something went wrong while building your wrap. Please try again.")
      }
      setLoading(false)
      setProgress(null)
      return
    }

    // The wrap is ready: show it now. Saving only powers the share link, so it
    // runs in the background and a failure never hides the wrap.
    setWrapData(data)
    setWrapMode(config.wrapMode || "simple")
    setLoading(false)
    setProgress(null)

    if (isSharingEnabled()) {
      saveWrapWithRetry(config.username, config.platform, config.narrationMode || "coach", data)
        .then((id) => {
          setShareId(id)
          window.history.pushState({}, "", `?id=${id}`)
        })
        .catch((saveError) => {
          console.error("Failed to save wrap:", saveError)
          toast.error("We couldn't save a share link, but your wrap is all here.")
        })
    }
  }

  if (wrapData) {
    return (
      <WrapPreview
        data={wrapData}
        shareId={shareId}
        wrapMode={wrapMode}
        onReset={() => {
          setWrapData(null)
          setError(null)
          setShareId(null)
          window.history.pushState({}, "", "/")
        }}
      />
    )
  }

  return (
    <main className="min-h-screen bg-background text-foreground overflow-x-hidden">
      <div className="container mx-auto px-4 py-12 md:py-24 space-y-24">
        <section className="flex flex-col items-center text-center space-y-8 max-w-4xl mx-auto">
          <LandingHero />
          <UsernameInput onGenerate={handleGenerateWrap} isLoading={loading} />
          
          {loading && progress && (
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {progress}
            </p>
          )}

          {error && (
            <div className="w-full max-w-lg p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive">
              <p className="text-sm font-medium">{error}</p>
            </div>
          )}
        </section>

        <section id="features" className="space-y-12">
          <div className="text-center space-y-4">
            <h2 className="text-3xl md:text-5xl font-bold tracking-tight text-gradient from-primary to-accent">
              Master Your Game
            </h2>
            <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
              Real numbers from every game you played this year, with coach notes on what to work on next.
            </p>
          </div>
          <FeaturesGrid />
        </section>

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
