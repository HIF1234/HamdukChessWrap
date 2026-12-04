import { HAMDUK_PLAY_BASE } from "./platforms/hamduk"

export { HAMDUK_PLAY_BASE }

export interface HamdukBot {
  id: string
  name: string
  hometown: string
  rating: number
  tier: "free" | "plus"
  catchphrase: string
}

// Mirrors src/lib/bot-personas.ts on the play platform (plan §5). Keep in sync
// until the platform exposes /api/app/v1/bots.
export const HAMDUK_BOTS: HamdukBot[] = [
  { id: "army_legend", name: "Army Legend", hometown: "Abeokuta", rating: 500, tier: "free", catchphrase: "Still learning the pieces" },
  { id: "agbero", name: "Agbero", hometown: "Lagos Island", rating: 800, tier: "free", catchphrase: "Street smart, chess dumb" },
  { id: "iyaamala", name: "Iyaamala", hometown: "Ibadan", rating: 1000, tier: "free", catchphrase: "Plays by feeling" },
  { id: "baba_ijebu", name: "Baba Ijebu", hometown: "Ijebu-Ode", rating: 1200, tier: "free", catchphrase: "Lucky but tricky" },
  { id: "mama_cass", name: "Mama Cass", hometown: "Port Harcourt", rating: 1400, tier: "free", catchphrase: "Patient and dangerous" },
  { id: "area_father", name: "Area Father", hometown: "Mushin, Lagos", rating: 1600, tier: "plus", catchphrase: "Controls the street" },
  { id: "zobo_master", name: "Zobo Master", hometown: "Kano", rating: 1800, tier: "plus", catchphrase: "Calculated cool" },
  { id: "third_mainland", name: "Third Mainland", hometown: "Lagos Mainland", rating: 2000, tier: "plus", catchphrase: "Long game thinker" },
  { id: "eko_atlantic", name: "Eko Atlantic", hometown: "Eko Atlantic", rating: 2200, tier: "plus", catchphrase: "Built different" },
  { id: "queen_amina", name: "Queen Amina", hometown: "Zaria", rating: 2400, tier: "plus", catchphrase: "Warrior queen" },
  { id: "obafemi", name: "Obafemi", hometown: "Ile-Ife", rating: 2600, tier: "plus", catchphrase: "The professor" },
  { id: "oduduwa", name: "Oduduwa", hometown: "Ile-Ife", rating: 2800, tier: "plus", catchphrase: "Ancient and wise" },
  { id: "naija_legend", name: "Naija Legend", hometown: "Abuja", rating: 3000, tier: "plus", catchphrase: "Unbeatable" },
]

/** The bot closest to the player's rating (ties go to the lower-rated bot). */
export function nearestBot(rating: number): HamdukBot {
  return HAMDUK_BOTS.reduce((best, bot) =>
    Math.abs(bot.rating - rating) < Math.abs(best.rating - rating) ? bot : best,
  )
}

/** Strongest bot on the free tier: the warm-up when the twin needs Hamduk Plus. */
export function strongestFreeBot(): HamdukBot {
  return HAMDUK_BOTS.filter((b) => b.tier === "free").at(-1)!
}

export type HamdukPlacement = "bot_twin" | "outro" | "landing" | "coach_plan" | "no_games" | "invite"

/** Every link into the play app carries UTM tags so we can see what the wrap brings in. */
export function hamdukUrl(path: string, placement: HamdukPlacement, params: Record<string, string> = {}): string {
  const url = new URL(path, HAMDUK_PLAY_BASE)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  url.searchParams.set("utm_source", "chesswrap")
  url.searchParams.set("utm_medium", "wrap")
  url.searchParams.set("utm_campaign", "wrap2026")
  url.searchParams.set("utm_content", placement)
  return url.toString()
}

export const playBotUrl = (bot: HamdukBot, placement: HamdukPlacement = "bot_twin") =>
  hamdukUrl("/play/bot", placement, { bot: bot.id })
