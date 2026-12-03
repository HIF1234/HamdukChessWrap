import ecoCodesData from "./eco-codes.json"

const ECO_CODES: Record<string, string> = ecoCodesData

/** Family = the text before ":" in a "Family: Variation" opening name. */
export function openingFamily(name: string): string {
  return name.split(":")[0].trim()
}

/**
 * The family players think of when counting openings: "King's Gambit Accepted"
 * and "King's Gambit Declined" are both "King's Gambit". (openingFamily keeps
 * the ECO spelling, which Chess.com URL matching needs.)
 */
export function openingGroup(name: string): string {
  return openingFamily(name).replace(/ (Accepted|Declined|Refused)$/, "")
}

// Every family name the ECO table knows ("Sicilian Defense", "Queen's Gambit Declined", ...),
// longest first so the most specific prefix wins when matching a Chess.com slug.
const KNOWN_FAMILIES = Array.from(new Set(Object.values(ECO_CODES).map(openingFamily))).sort(
  (a, b) => b.length - a.length,
)

/** Opening name from the ECO table. Only a fallback: each code maps to one sub-variation. */
export function openingFromEco(eco?: string): string | undefined {
  if (!eco) return undefined
  return ECO_CODES[eco]
}

/**
 * Chess.com gives each game an opening URL such as
 * https://www.chess.com/openings/Sicilian-Defense-Najdorf-Variation-6.Be3-e5
 * The slug is far more precise than the ECO code, so we turn it back into
 * "Sicilian Defense: Najdorf Variation" (move suffix dropped).
 */
export function openingFromChessComUrl(url?: string): string | undefined {
  if (!url) return undefined
  const slug = url.split("/openings/")[1]
  if (!slug) return undefined

  const words: string[] = []
  for (const part of decodeURIComponent(slug).split("-")) {
    // The move suffix starts at the first token that begins with a digit ("6.Be3", "3...c5").
    if (/^\d/.test(part)) break
    if (part === "") continue
    words.push(part)
  }
  if (words.length === 0) return undefined

  const name = words
    .join(" ")
    .replace(/\bKings\b/g, "King's")
    .replace(/\bQueens\b/g, "Queen's")
    .replace(/\bBishops\b/g, "Bishop's")
    .replace(/\bAlekhines\b/g, "Alekhine's")
    .replace(/\bBirds\b/g, "Bird's")

  let family = KNOWN_FAMILIES.find((f) => name === f || name.startsWith(`${f} `))
  if (!family) {
    // Not in the ECO table: split after the first "kind" word ("Indian Game", "London System").
    const kind = words.findIndex((w) => FAMILY_ENDINGS.has(w))
    if (kind >= 0) family = name.split(" ").slice(0, kind + 1).join(" ")
  }
  if (!family || family === name) return name
  return `${family}: ${name.slice(family.length + 1)}`
}

const FAMILY_ENDINGS = new Set(["Opening", "Game", "Defense", "Defence", "Attack", "System", "Gambit"])

export type GambitKind = "accepted" | "declined" | "played"

/**
 * A gambit only when the opening's own name says so. (The old check counted every
 * ECO C30–C59 opening, i.e. the Italian, Scotch, Petrov and Two Knights, as gambits.)
 */
export function gambitKind(openingName?: string): GambitKind | null {
  if (!openingName || !/gambit/i.test(openingName)) return null
  if (/declined/i.test(openingName)) return "declined"
  if (/accepted/i.test(openingName)) return "accepted"
  return "played"
}

export const UNKNOWN_OPENING = "Unknown Opening"

export function isKnownOpening(name?: string): name is string {
  return Boolean(name && name !== UNKNOWN_OPENING && !/^[A-E]\d\d$/.test(name))
}
