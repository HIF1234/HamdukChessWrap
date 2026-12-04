"use client"

import type React from "react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { WrapConfig, Platform, CoachLanguage } from "@/lib/types"
import { ChevronRight, Loader2, Search, Brain, Flame } from "lucide-react"
import { cn } from "@/lib/utils"
import { WRAP_YEAR } from "@/lib/constants"
import { unlockAudio } from "@/lib/music"

const PLATFORMS: { id: Platform; label: string; tag?: string }[] = [
  { id: "chess.com", label: "Chess.com" },
  { id: "lichess", label: "Lichess" },
  { id: "hamduk", label: "Hamduk Chess", tag: "Africa first" },
]

interface UsernameInputProps {
  onGenerate: (config: WrapConfig) => void
  isLoading: boolean
  /** The last attempt, so a failed search keeps its username and platform */
  initial?: WrapConfig | null
}

export function UsernameInput({ onGenerate, isLoading, initial }: UsernameInputProps) {
  const [username, setUsername] = useState(initial?.username ?? "")
  const [platform, setPlatform] = useState<Platform>(initial?.platform ?? "chess.com")
  const [narrationMode, setNarrationMode] = useState<"coach" | "roast">(initial?.narrationMode === "roast" ? "roast" : "coach")
  const [language, setLanguage] = useState<CoachLanguage>(initial?.language ?? "english")
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!username.trim()) return
    unlockAudio()
    onGenerate({ username: username.trim(), platform, year: WRAP_YEAR, narrationMode, language })
  }

  return (
    <div className="w-full max-w-lg space-y-4">
      <div className="flex justify-center gap-4">
        <button
          type="button"
          onClick={() => setNarrationMode("coach")}
          aria-pressed={narrationMode === "coach"}
          className={cn(
            "flex items-center gap-2 px-4 py-2 rounded-full border transition-all",
            narrationMode === "coach"
              ? "bg-primary/20 border-primary text-primary"
              : "bg-muted border-border text-muted-foreground",
          )}
        >
          <Brain className="w-4 h-4" />
          <span className="text-sm font-bold uppercase tracking-wider">Coach Mode</span>
        </button>
        <button
          type="button"
          onClick={() => setNarrationMode("roast")}
          aria-pressed={narrationMode === "roast"}
          className={cn(
            "flex items-center gap-2 px-4 py-2 rounded-full border transition-all",
            narrationMode === "roast"
              ? "bg-destructive/20 border-destructive text-destructive"
              : "bg-muted border-border text-muted-foreground",
          )}
        >
          <Flame className="w-4 h-4" />
          <span className="text-sm font-bold uppercase tracking-wider">Roast Mode</span>
        </button>
      </div>

      <div role="group" aria-label="Coach's take language" className="flex items-center justify-center gap-2 text-sm">
        <span className="text-muted-foreground">Coach talks in</span>
        {(["english", "pidgin"] as const).map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => setLanguage(l)}
            aria-pressed={language === l}
            className={cn(
              "min-h-9 rounded-full border px-3 font-bold transition-all",
              language === l ? "border-primary bg-primary/15 text-foreground" : "border-border bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            {l === "english" ? "English" : "Pidgin"}
          </button>
        ))}
      </div>

      <div role="radiogroup" aria-label="Where do you play?" className="grid grid-cols-3 gap-2">
        {PLATFORMS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={platform === p.id}
            onClick={() => setPlatform(p.id)}
            className={cn(
              "flex min-h-12 flex-col items-center justify-center rounded-xl border px-2 py-2 text-sm font-bold transition-all",
              platform === p.id
                ? "border-primary bg-primary/15 text-foreground"
                : "border-border bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            {p.label}
            {p.tag && <span className="text-[11px] font-normal text-primary">{p.tag}</span>}
          </button>
        ))}
      </div>

      <div className="w-full bg-card border border-border/50 p-2 rounded-2xl shadow-2xl shadow-primary/10 transition-all focus-within:ring-2 focus-within:ring-primary/20">
        <form onSubmit={handleSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
              <Search className="w-5 h-5" />
            </div>
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={`Your ${PLATFORMS.find((p) => p.id === platform)!.label} username`}
              aria-label={`Your ${PLATFORMS.find((p) => p.id === platform)!.label} username`}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="pl-10 h-12 bg-transparent border-none focus-visible:ring-0 text-lg placeholder:text-muted-foreground/50"
            />
          </div>
          <Button
            disabled={!username.trim() || isLoading}
            size="lg"
            className="h-12 px-6 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 transition-all active:scale-95"
          >
            {isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <>
                Wrap it
                <ChevronRight className="w-5 h-5 ml-1" />
              </>
            )}
          </Button>
        </form>
      </div>
    </div>
  )
}
