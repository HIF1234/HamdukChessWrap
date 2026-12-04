import { generateText, Output, type LanguageModel } from "ai"
import { google, type GoogleLanguageModelOptions } from "@ai-sdk/google"
import { CoachNoteSchema, GATEWAY_MODEL, NARRATION_INSTRUCTIONS, narrationPrompt, type CoachNote, type NarrationDigest } from "./narration"

type Thinking = NonNullable<NonNullable<GoogleLanguageModelOptions["thinkingConfig"]>["thinkingLevel"]>

/**
 * Gemini (free tier, project key), tried in order when one is busy or slow. A three-line note
 * needs little reasoning, so each runs at its lowest supported thinking level. The browser waits
 * 15 s in all, so the time limits add up to less than that.
 */
export const GEMINI_MODELS: { id: string; thinking: Thinking; timeoutMs: number }[] = [
  // Live check (4 December 2026): Flash-Lite answers in about 2 s; 3.8 Flash was slow or busy
  // on this key, so it's left out.
  { id: "gemini-3.5-flash-lite", thinking: "minimal", timeoutMs: 5_000 },
  { id: "gemini-3.5-flash", thinking: "minimal", timeoutMs: 8_000 },
]

type Candidate = { id: string; model: LanguageModel; timeoutMs: number; thinking?: Thinking }

function candidates(): Candidate[] {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) return [{ id: GATEWAY_MODEL, model: GATEWAY_MODEL, timeoutMs: 10_000 }]
  return GEMINI_MODELS.map((m) => ({ id: `google/${m.id}`, model: google(m.id), timeoutMs: m.timeoutMs, thinking: m.thinking }))
}

async function once(digest: NarrationDigest, model: LanguageModel, timeoutMs: number, thinking?: Thinking): Promise<CoachNote> {
  const { output } = await generateText({
    model,
    instructions: NARRATION_INSTRUCTIONS,
    prompt: narrationPrompt(digest),
    output: Output.object({ schema: CoachNoteSchema }),
    maxOutputTokens: 600,
    timeout: timeoutMs,
    maxRetries: 0,
    providerOptions: thinking ? { google: { thinkingConfig: { thinkingLevel: thinking } } satisfies GoogleLanguageModelOptions } : undefined,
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
      return { ...(await once(digest, c.model, c.timeoutMs, c.thinking)), model: c.id }
    } catch (error) {
      last = error
      console.error(`[narrate] ${c.id}:`, error instanceof Error ? error.message : error)
    }
  }
  throw last
}
