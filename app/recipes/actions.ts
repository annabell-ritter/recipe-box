"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { extractRecipeFromFile, NoRecipeFoundError, type ExtractedRecipe } from "@/lib/ai";
import { isTestSubstituteOn } from "@/lib/ai-test-substitute";
import { getOptionalUser } from "@/lib/auth";
import {
  IMPORT_MAX_BYTES,
  IMPORT_NO_FILE_MESSAGE,
  IMPORT_TOO_LARGE_MESSAGE,
  type ImportFileType,
} from "@/lib/import-limits";
import {
  createRecipe,
  deleteRecipe,
  NotSignedInError,
  TEXT_MAX_LENGTH,
  TITLE_MAX_LENGTH,
  updateRecipe,
  type RecipeFieldErrors,
  type RecipeInput,
  type SaveRecipeResult,
} from "@/lib/recipes";

/**
 * Server actions for the recipe pages. They are public endpoints, so they
 * never trust the browser: every call goes through lib/recipes.ts, which
 * verifies the signed-in user and validates the input on the server.
 * No action reads a user_id from the form or the URL.
 */

export type RecipeFormState = {
  fieldErrors?: RecipeFieldErrors;
  formError?: string;
};

/** Reads only the three recipe fields; anything else in the form is ignored. */
function readRecipeFields(formData: FormData): RecipeInput {
  return {
    title: formData.get("title"),
    ingredients: formData.get("ingredients"),
    instructions: formData.get("instructions"),
  };
}

async function runOrRedirectToLogin<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof NotSignedInError) redirect("/auth/login");
    throw error;
  }
}

function toFormState(result: Exclude<SaveRecipeResult, { ok: true }>): RecipeFormState {
  if ("fieldErrors" in result) return { fieldErrors: result.fieldErrors };
  return { formError: "This recipe could not be found." };
}

export async function createRecipeAction(
  _previous: RecipeFormState,
  formData: FormData,
): Promise<RecipeFormState> {
  const result = await runOrRedirectToLogin(() =>
    createRecipe(readRecipeFields(formData)),
  );
  if (!result.ok) return toFormState(result);

  revalidatePath("/recipes");
  redirect("/recipes");
}

export async function updateRecipeAction(
  id: string,
  _previous: RecipeFormState,
  formData: FormData,
): Promise<RecipeFormState> {
  const result = await runOrRedirectToLogin(() =>
    updateRecipe(id, readRecipeFields(formData)),
  );
  if (!result.ok) return toFormState(result);

  revalidatePath("/recipes");
  redirect("/recipes");
}

export async function deleteRecipeAction(id: string): Promise<void> {
  // A missing or someone else's recipe is treated the same as a deleted one,
  // so the response never reveals whether an id exists.
  await runOrRedirectToLogin(() => deleteRecipe(id));

  revalidatePath("/recipes");
  redirect("/recipes");
}

// ---------------------------------------------------------------------------
// Recipe import (photo or PDF -> AI -> pre-filled form)
// ---------------------------------------------------------------------------

export type ImportRecipeState = {
  extracted?: ExtractedRecipe;
  error?: string;
};

// Soft per-user import limit. Uploaded files are never stored, so there is
// nothing in the database to count from; this counter lives in the memory of
// one server instance. On Vercel each instance has its own counter and it
// resets whenever an instance restarts, so it only slows down heavy use. The
// OpenRouter spending limit on the API key is the hard cap on cost.
const IMPORT_WINDOW_MS = 60 * 60 * 1000;
const IMPORT_WINDOW_LIMIT = 10;
const importTimes = new Map<string, number[]>();

function recentImports(userId: string): number[] {
  const since = Date.now() - IMPORT_WINDOW_MS;
  return (importTimes.get(userId) ?? []).filter((t) => t > since);
}

/** Counts an import that reached the model and got an answer. */
function recordImport(userId: string) {
  importTimes.set(userId, [...recentImports(userId), Date.now()]);
}

/**
 * Detects the real file type from its first bytes. The browser's file name
 * and declared type are not trusted.
 */
function detectFileType(bytes: Uint8Array): ImportFileType | null {
  const startsWith = (sig: number[], offset = 0) =>
    sig.every((byte, i) => bytes[offset + i] === byte);
  const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(ascii("RIFF")) && startsWith(ascii("WEBP"), 8)) return "image/webp";
  if (startsWith(ascii("%PDF-"))) return "application/pdf";
  return null;
}

/**
 * Reads a recipe from an uploaded photo or PDF and returns it for the user
 * to review. Nothing is saved here: the file stays in memory for this request
 * only, and the recipe is saved later through createRecipeAction.
 */
export async function importRecipeAction(formData: FormData): Promise<ImportRecipeState> {
  const user = await getOptionalUser();
  if (!user) redirect("/auth/login");

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: IMPORT_NO_FILE_MESSAGE };
  }
  if (file.size > IMPORT_MAX_BYTES) {
    return { error: IMPORT_TOO_LARGE_MESSAGE };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mimeType = detectFileType(bytes);
  if (!mimeType) {
    return { error: "This file type is not supported. Please use a JPG, PNG, WebP or PDF." };
  }

  // Test runs (fake AI, local dev server only) do not count towards the limit.
  const countsTowardsLimit = !(await isTestSubstituteOn());
  if (countsTowardsLimit && recentImports(user.id).length >= IMPORT_WINDOW_LIMIT) {
    return { error: "You have imported a lot of recipes in the last hour. Please try again later." };
  }

  try {
    const extracted = await extractRecipeFromFile(
      { bytes, mimeType },
      { title: TITLE_MAX_LENGTH, text: TEXT_MAX_LENGTH },
    );
    if (countsTowardsLimit) recordImport(user.id);
    return { extracted };
  } catch (error) {
    // Only answers from the model count; outages and errors do not.
    if (error instanceof NoRecipeFoundError) {
      if (countsTowardsLimit) recordImport(user.id);
      return { error: "We couldn't find a recipe in this file. Please try a clearer photo or another file." };
    }
    // Log only the error type and status code, never the file or request details.
    const status = (error as { statusCode?: number })?.statusCode;
    console.error("Recipe import model call failed", { name: (error as Error)?.name, status });
    return { error: "The recipe could not be read right now. Please try again." };
  }
}
