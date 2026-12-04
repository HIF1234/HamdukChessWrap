"use client"

import { useEffect } from "react"
import { ArrowLeft } from "lucide-react"
import { HAMDUK_BOTS, hamdukUrl, playBotUrl } from "@/lib/hamduk"
import { platformLabel } from "@/lib/platforms/shared"
import { track } from "@/lib/analytics"
import type { Platform } from "@/lib/types"

/** Whole days left in the year, counting today, in the player's local time. */
export function daysLeftInYear(year: number, now = new Date()): number {
  if (now.getFullYear() !== year) return 0
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((new Date(year + 1, 0, 1).getTime() - today.getTime()) / 86_400_000)
}

export function inviteText(): string {
  return `Let's play chess on Hamduk Chess, built for Africa. Free, no download. Play me here: ${hamdukUrl("/", "invite")}`
}

interface NoGamesProps {
  username: string
  platform: Platform
  year: number
  onBack: () => void
}

/**
 * Nobody leaves empty-handed: an account with no games this year gets a reason
 * and an easy first step to start their story on Hamduk Chess.
 */
export function NoGames({ username, platform, year, onBack }: NoGamesProps) {
  const days = daysLeftInYear(year)
  const where = platformLabel(platform)
  const firstBot = HAMDUK_BOTS[0]
  const onHamduk = platform === "hamduk"

  useEffect(() => {
    track("no_games_shown", { platform })
  }, [platform])
  const clicked = (placement: string) => () => track("hamduk_cta_clicked", { placement })

  return (
    <main className="min-h-screen bg-[#FFC20E] text-black">
      <div className="mx-auto max-w-2xl px-5 pb-16 pt-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 font-bold hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-black"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Try another username
        </button>

        <p className="mt-8 text-base font-bold">Hamduk Chess Wrap {year}</p>
        <h1 className="font-display mt-2 text-5xl font-extrabold leading-none md:text-6xl" style={{ fontStretch: "115%" }}>
          Every great wrap starts with one game.
        </h1>
        <p className="mt-5 text-lg">
          {onHamduk ? (
            <>
              <span className="font-bold break-words">{username}</span> hasn&apos;t finished a game on Hamduk Chess in {year} yet.
            </>
          ) : (
            <>
              We couldn&apos;t find any {year} games for <span className="font-bold break-words">{username}</span> on {where}.
            </>
          )}{" "}
          {days > 0
            ? `There ${days === 1 ? "is 1 day" : `are ${days} days`} left in ${year}. That's enough time to give your wrap a story worth sharing.`
            : "Your next wrap starts with the next game you play."}
        </p>

        <ol className="mt-10 space-y-4">
          <li className="rounded-2xl bg-black p-5 text-[#FFC20E]">
            <p className="font-display text-2xl font-extrabold">1. Play your first game today</p>
            <p className="mt-1 text-base text-white">
              Free, no download, no sign-up. Start with {firstBot.name} from {firstBot.hometown}, our friendliest bot, or play a
              real person.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <a
                href={hamdukUrl("/", "no_games")}
                onClick={clicked("no_games")}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 items-center rounded-full bg-[#FFC20E] px-6 text-base font-bold text-black outline-offset-4 outline-[#FFC20E] focus-visible:outline-2"
              >
                Play now on Hamduk Chess
              </a>
              <a
                href={playBotUrl(firstBot, "no_games")}
                onClick={clicked("no_games")}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 items-center rounded-full border-2 border-[#FFC20E] px-5 text-base font-bold outline-offset-4 outline-[#FFC20E] focus-visible:outline-2"
              >
                Play {firstBot.name} ({firstBot.rating})
              </a>
            </div>
          </li>

          <li className="rounded-2xl border-2 border-black p-5">
            <p className="font-display text-2xl font-extrabold">2. Bring a friend</p>
            <p className="mt-1 text-base">
              Chess is better when you know who&apos;s on the other side. Send a friend a link and settle who&apos;s the better
              player.
            </p>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(inviteText())}`}
              onClick={clicked("invite")}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex min-h-12 items-center rounded-full bg-[#008751] px-6 text-base font-bold text-white outline-offset-4 outline-black focus-visible:outline-2"
            >
              Invite on WhatsApp
            </a>
          </li>

          <li className="rounded-2xl border-2 border-black p-5">
            <p className="font-display text-2xl font-extrabold">3. Come back for your wrap</p>
            <p className="mt-1 text-base">
              Play a few games on Hamduk Chess, then make your wrap again with your Hamduk username. The more you play, the more
              your wrap has to say.
            </p>
          </li>
        </ol>

        <section aria-labelledby="why-hamduk" className="mt-10">
          <h2 id="why-hamduk" className="font-display text-3xl font-extrabold leading-tight">
            Help build African chess.
          </h2>
          <p className="mt-3 text-lg">
            Hamduk Chess is a home for chess in Africa: Nigerian bots from Abeokuta to Zaria, thousands of puzzles, and a coach
            who explains your games in English or Pidgin. Every player who joins now makes it a stronger place to play for the
            next one. Be one of the first.
          </p>
        </section>

        <p className="mt-10 text-base">
          <a href="/w/demo" className="font-bold underline underline-offset-4 hover:no-underline">
            See what a full wrap looks like
          </a>
        </p>
      </div>
    </main>
  )
}
