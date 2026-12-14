import "server-only";
import { cookies } from "next/headers";
import type { ChatMessage, ChatReply, ExtractedRecipe } from "@/lib/ai";

// Same as EMBEDDING_DIMENSIONS in lib/ai.ts (a value import from there would
// be circular) and the vector(1536) column in the recipes table.
const EMBEDDING_DIMENSIONS = 1536;

/**
 * Test-only stand-in for the OpenRouter call, so Playwright tests make no
 * live model calls and spend no credits.
 *
 * It is used only when BOTH are true:
 * - the app runs on the local dev server (`npm run dev`). In a production
 *   build (Vercel, `next start`) NODE_ENV is "production" and this always
 *   returns false;
 * - the request carries the cookie below, which only the Playwright tests set.
 *
 * Everything else (sign-in check, validation, saving to Supabase) still runs
 * normally; only the model call is replaced.
 */
export const TEST_SUBSTITUTE_COOKIE = "e2e-fake-ai";

export async function isTestSubstituteOn(): Promise<boolean> {
  if (process.env.NODE_ENV !== "development") return false;
  const store = await cookies();
  return store.get(TEST_SUBSTITUTE_COOKIE)?.value === "1";
}

/**
 * A fixed, predictable reply. It says how many messages the model would have
 * received, so a test can confirm the saved history (the AI's memory) was
 * loaded and passed along with the new question. If the instructions held
 * recipes from the user's collection, their titles (and tags, if any) are
 * listed at the end, so a test can confirm the recipe search (RAG) found them.
 * A recipe marked as a favourite is followed by "(favourite)", and one whose
 * text did not reach the model in full (no closing </recipe>) by
 * "(incomplete)".
 *
 * A question containing TEST_CUT_OFF_MARKER gets a reply flagged as cut off,
 * as if the model had reached its output limit.
 */
export const TEST_CUT_OFF_MARKER = "[test: cut off]";

export function testSubstituteReply(messages: ChatMessage[], instructions = ""): ChatReply {
  const questionNumber = messages.filter((m) => m.role === "user").length;
  const last = messages[messages.length - 1]?.content ?? "";
  const count = `${messages.length} message${messages.length === 1 ? "" : "s"}`;
  // Tags, if the recipe has any, follow its title: "Title (Vegan, Sweet)".
  const titles = [
    ...instructions.matchAll(/<recipe title="([^"]*)">\n(?:Tags: ([^\n]*)\n)?((?:(?!<recipe )[\s\S])*)/g),
  ].map((m) => {
    let label = m[2] ? `${m[1]} (${m[2]})` : m[1];
    if (m[3].startsWith("Favourite: yes\n")) label += " (favourite)";
    return m[3].includes("</recipe>") ? label : `${label} (incomplete)`;
  });
  const context = titles.length > 0 ? ` [recipes: ${titles.join("; ")}]` : "";
  return {
    text: `Test reply ${questionNumber} (received ${count}): ${last}${context}`,
    cutOff: last.includes(TEST_CUT_OFF_MARKER),
  };
}

/**
 * A made-up embedding that still behaves like one: every word of 4+ letters
 * adds to one of the slots, so two texts sharing an unusual word come out
 * similar and unrelated texts do not. Slot 0 gets a small fixed value so the
 * vector is never all zeros (cosine distance is undefined for zero vectors).
 */
export function testSubstituteEmbedding(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  vector[0] = 0.01;
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []) {
    let hash = 0;
    for (const char of word) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
    vector[1 + (hash % (EMBEDDING_DIMENSIONS - 1))] += 1;
  }
  return vector;
}

/** A fixed recipe the import page shows instead of reading the uploaded file. */
export function testSubstituteExtraction(): ExtractedRecipe {
  return {
    title: "Test import: Apfelkuchen",
    ingredients: "200 g Mehl\n3 Äpfel\n2 Eier",
    instructions: "1. Äpfel schneiden.\n2. Teig rühren.\n3. 40 Minuten backen.",
  };
}

/** The fixed text the chat's voice input gets instead of a transcription. */
export const TEST_TRANSCRIPT = "Test transcript: Wie lange backe ich das Banana Bread?";

/**
 * Set together with TEST_SUBSTITUTE_COOKIE, this makes the fake transcription
 * act as if the transcription provider were down, so a test can check what
 * the user sees then.
 */
export const TEST_VOICE_UNAVAILABLE_COOKIE = "e2e-voice-unavailable";

/**
 * The fixed transcript, or null when the test asked for the provider to be
 * unavailable (the caller then fails the same way a real outage does).
 */
export async function testSubstituteTranscription(): Promise<string | null> {
  const store = await cookies();
  return store.get(TEST_VOICE_UNAVAILABLE_COOKIE)?.value === "1" ? null : TEST_TRANSCRIPT;
}
