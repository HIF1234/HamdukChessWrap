import { generateText, Output, type LanguageModel } from "ai"
import { google, type GoogleLanguageModelOptions } from "@ai-sdk/google"
import { CoachNoteSchema, GATEWAY_MODEL, NARRATION_INSTRUCTIONS, narrationPrompt, type CoachNote, type NarrationDigest } from "./narration"

/** Gemini first (free tier, project key); a lighter Gemini when the first is busy or slow. */
export const GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"] as const

type Candidate = { id: string; model: LanguageModel; timeoutMs: number }

function candidates(): Candidate[] {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) return [{ id: GATEWAY_MODEL, model: GATEWAY_MODEL, timeoutMs: 10_000 }]
  return GEMINI_MODELS.map((m) => ({ id: `google/${m}`, model: google(m), timeoutMs: 6_000 }))
}

async function once(digest: NarrationDigest, model: LanguageModel, timeoutMs: number): Promise<CoachNote> {
  const { output } = await generateText({
    model,
    instructions: NARRATION_INSTRUCTIONS,
    prompt: narrationPrompt(digest),
    output: Output.object({ schema: CoachNoteSchema }),
    maxOutputTokens: 600,
    timeout: timeoutMs,
    maxRetries: 0,
    // A three-line note needs no long reasoning; minimal thinking keeps it fast.
    providerOptions: { google: { thinkingConfig: { thinkingLevel: "minimal" } } satisfies GoogleLanguageModelOptions },
  })
  return output
}

/** Stats digest in, validated note out. Tries each model in turn; throws if all fail. */
export async function narrate(
  digest: NarrationDigest,
  models: Candidate[] | LanguageModel = candidates(),
): Promise<CoachNote & { model: string }> {
  const list = Array.isArray(models) ? models : [{ id: "custom", model: models, timeoutMs: 10_000 }]
  let last: unknown
  for (const c of list) {
    try {
      return { ...(await once(digest, c.model, c.timeoutMs)), model: c.id }
    } catch (error) {
      last = error
      console.error(`[narrate] ${c.id}:`, error instanceof Error ? error.message : error)
    }
  }
  throw last
}
