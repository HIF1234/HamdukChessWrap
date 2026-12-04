"use client"

import type React from "react"
import { useState } from "react"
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

  const on = "border-[#FFC20E] bg-[#FFC20E] text-black"
  const off = "border-white/25 bg-white/5 text-white hover:bg-white/10"
  return (
    <div className="w-full space-y-4">
      <div role="group" aria-label="How should your wrap talk to you?" className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setNarrationMode("coach")} aria-pressed={narrationMode === "coach"} className={cn("flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 px-3 text-base font-bold transition-colors", narrationMode === "coach" ? on : off)}>
          <Brain className="size-4" aria-hidden="true" /> Coach mode
        </button>
        <button type="button" onClick={() => setNarrationMode("roast")} aria-pressed={narrationMode === "roast"} className={cn("flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 px-3 text-base font-bold transition-colors", narrationMode === "roast" ? on : off)}>
          <Flame className="size-4" aria-hidden="true" /> Roast mode
        </button>
      </div>

      <div role="group" aria-label="Coach's take language" className="flex items-center gap-2 text-sm">
        <span className="text-white/80">Coach talks in</span>
        {(["english", "pidgin"] as const).map((l) => (
          <button key={l} type="button" onClick={() => setLanguage(l)} aria-pressed={language === l} className={cn("min-h-9 rounded-full border-2 px-3 font-bold transition-colors", language === l ? on : off)}>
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
            className={cn("flex min-h-14 flex-col items-center justify-center rounded-xl border-2 px-2 py-2 text-sm font-bold leading-tight transition-colors", platform === p.id ? on : off)}
          >
            {p.label}
            {p.tag && <span className="text-[11px] font-normal">{p.tag}</span>}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 size-5 -translate-y-1/2 text-white/60" aria-hidden="true" />
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={`Your ${PLATFORMS.find((p) => p.id === platform)!.label} username`}
            aria-label={`Your ${PLATFORMS.find((p) => p.id === platform)!.label} username`}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="h-12 w-full rounded-xl border-2 border-white/25 bg-white/5 pl-10 pr-3 text-lg text-white placeholder:text-white/50 focus:border-[#FFC20E] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={!username.trim() || isLoading}
          className="inline-flex h-12 shrink-0 items-center rounded-xl bg-[#FFC20E] px-5 text-base font-bold text-black transition-transform active:scale-95 disabled:opacity-50"
        >
          {isLoading ? <Loader2 className="size-5 animate-spin" aria-label="Loading" /> : <>Wrap it<ChevronRight className="ml-1 size-5" aria-hidden="true" /></>}
        </button>
      </form>
    </div>
  )
}
