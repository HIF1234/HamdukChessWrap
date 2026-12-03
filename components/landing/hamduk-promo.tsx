"use client"

import { HAMDUK_BOTS, hamdukUrl, playBotUrl } from "@/lib/hamduk"
import { track } from "@/lib/analytics"

const clicked = () => track("hamduk_cta_clicked", { placement: "landing" })

/** Plan §5.1: "Play chess, Africa first", with the Nigerian bot roster. */
export function HamdukPromo() {
  return (
    <section aria-labelledby="hamduk-promo" className="rounded-3xl bg-[#FFC20E] px-5 py-10 text-black md:px-10">
      <p className="text-base font-bold">From the makers of this wrap</p>
      <h2 id="hamduk-promo" className="font-display mt-1 text-4xl font-extrabold leading-none md:text-6xl" style={{ fontStretch: "115%" }}>
        Play chess, Africa first.
      </h2>
      <p className="mt-4 max-w-2xl text-lg">
        Hamduk Chess: play as a guest with no sign-up, challenge a friend with a WhatsApp link, solve 53,000+ puzzles, and
        talk through your games with a coach in English or Pidgin.
      </p>

      <ul className="-mx-5 mt-8 flex snap-x gap-3 overflow-x-auto px-5 pb-2 md:mx-0 md:px-0" aria-label="Nigerian bots">
        {HAMDUK_BOTS.map((bot) => (
          <li key={bot.id} className="w-40 shrink-0 snap-start">
            <a
              href={playBotUrl(bot, "landing")}
              onClick={clicked}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-full flex-col rounded-2xl border-2 border-black p-3 outline-offset-4 outline-black transition-colors hover:bg-black/5 focus-visible:outline-2"
            >
              <span
                aria-hidden="true"
                className="font-display flex size-12 items-center justify-center rounded-full bg-black text-lg font-extrabold text-[#FFC20E]"
              >
                {bot.name
                  .split(" ")
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 2)}
              </span>
              <span className="mt-3 text-base font-bold leading-tight">{bot.name}</span>
              <span className="text-sm">
                {bot.rating} · {bot.hometown}
              </span>
              <span className="mt-auto pt-2 text-xs font-bold">{bot.tier === "free" ? "Free" : "Hamduk Plus"}</span>
            </a>
          </li>
        ))}
      </ul>

      <div className="mt-8 flex flex-wrap items-center gap-4">
        <a
          href={hamdukUrl("/", "landing")}
          onClick={clicked}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center rounded-full bg-black px-6 text-base font-bold text-[#FFC20E] outline-offset-4 outline-black focus-visible:outline-2"
        >
          Play now, no sign-up
        </a>
        <p className="text-sm">Free: 5 bots and 20 puzzles a day.</p>
      </div>
    </section>
  )
}
