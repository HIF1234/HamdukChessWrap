import { generateText, Output, type LanguageModel } from "ai"
import { google } from "@ai-sdk/google"
import { CoachNoteSchema, GATEWAY_MODEL, GEMINI_MODEL, NARRATION_INSTRUCTIONS, narrationPrompt, type CoachNote, type NarrationDigest } from "./narration"

function defaultModel(): LanguageModel {
  return process.env.GOOGLE_GENERATIVE_AI_API_KEY ? google(GEMINI_MODEL) : GATEWAY_MODEL
}

/** One model call: stats digest in, validated note out. Throws on timeout, refusal or bad output. */
export async function narrate(digest: NarrationDigest, model: LanguageModel = defaultModel()): Promise<CoachNote> {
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
