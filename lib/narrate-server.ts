import { generateText, Output, type LanguageModel } from "ai"
import { CoachNoteSchema, NARRATION_INSTRUCTIONS, NARRATION_MODEL, narrationPrompt, type CoachNote, type NarrationDigest } from "./narration"

/** One model call: stats digest in, validated note out. Throws on timeout, refusal or bad output. */
export async function narrate(digest: NarrationDigest, model: LanguageModel = NARRATION_MODEL): Promise<CoachNote> {
  const { output } = await generateText({
    model,
    instructions: NARRATION_INSTRUCTIONS,
    prompt: narrationPrompt(digest),
    output: Output.object({ schema: CoachNoteSchema }),
    maxOutputTokens: 400,
    timeout: 10_000,
    maxRetries: 1,
  })
  return output
}
