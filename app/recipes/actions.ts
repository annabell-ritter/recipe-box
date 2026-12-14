"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { extractRecipeFromFile, NoRecipeFoundError, type ExtractedRecipe } from "@/lib/ai";
import { isTestSubstituteOn } from "@/lib/ai-test-substitute";
import { getVerifiedUser } from "@/lib/auth";
import { detectFileType } from "@/lib/file-type";
import {
  IMPORT_MAX_BYTES,
  IMPORT_NO_FILE_MESSAGE,
  IMPORT_TOO_LARGE_MESSAGE,
} from "@/lib/import-limits";
import { stripAndResizePhoto, UnreadablePhotoError } from "@/lib/photo-processing";
import {
  PHOTO_LIMIT_MESSAGE,
  PHOTO_MAX_BYTES,
  PHOTO_TOO_LARGE_MESSAGE,
  PHOTO_WRONG_TYPE_MESSAGE,
} from "@/lib/photo-limits";
import {
  addRecipePhoto,
  createRecipe,
  deleteRecipe,
  NotSignedInError,
  removeRecipePhoto,
  setRecipeFavourite,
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
  /**
   * Another of the user's recipes has this title, so nothing was saved.
   * `of` is null if that recipe could not be looked up.
   */
  duplicateTitle?: { of: { id: string; title: string } | null };
};

/** Reads only the recipe fields and tags; anything else in the form is ignored. */
function readRecipeFields(formData: FormData): RecipeInput {
  return {
    title: formData.get("title"),
    ingredients: formData.get("ingredients"),
    instructions: formData.get("instructions"),
    // Checked again in lib/recipes.ts: only known tags are kept.
    tags: formData.getAll("tags"),
  };
}

async function runOrRedirectToLogin<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof NotSignedInError) redirect("/auth/signout");
    throw error;
  }
}

function toFormState(result: Exclude<SaveRecipeResult, { ok: true }>): RecipeFormState {
  if ("fieldErrors" in result) return { fieldErrors: result.fieldErrors };
  if ("duplicateOf" in result) return { duplicateTitle: { of: result.duplicateOf } };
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
  revalidatePath(`/recipes/${id}`);
  // Back to the reading view of the saved recipe, with any new photos.
  redirect(`/recipes/${id}`);
}

export async function deleteRecipeAction(id: string): Promise<void> {
  // A missing or someone else's recipe is treated the same as a deleted one,
  // so the response never reveals whether an id exists.
  await runOrRedirectToLogin(() => deleteRecipe(id));

  revalidatePath("/recipes");
  redirect("/recipes");
}

/**
 * Marks a recipe as a favourite or not. The value is checked again in
 * lib/recipes.ts, since a server action can be called with anything.
 */
export async function setFavouriteAction(
  id: string,
  favourite: boolean,
): Promise<{ ok: boolean }> {
  const ok = await runOrRedirectToLogin(() => setRecipeFavourite(id, favourite));

  if (ok) {
    revalidatePath("/recipes");
    revalidatePath(`/recipes/${id}`);
    revalidatePath("/favourites");
  }
  return { ok };
}

// ---------------------------------------------------------------------------
// Recipe photos (edit page)
// ---------------------------------------------------------------------------

export type PhotoActionState = { error?: string };

// Soft per-user upload limit, in the memory of one server instance (same
// caveats as the import limit below). The real caps are the 5 photos per
// recipe and the 4 MB per photo; this only slows down a script that keeps
// uploading and removing photos.
const PHOTO_WINDOW_MS = 60 * 60 * 1000;
const PHOTO_WINDOW_LIMIT = 30;
const photoUploadTimes = new Map<string, number[]>();

function recentPhotoUploads(userId: string): number[] {
  const since = Date.now() - PHOTO_WINDOW_MS;
  return (photoUploadTimes.get(userId) ?? []).filter((t) => t > since);
}

/**
 * Adds a photo to one of the user's recipes. The photo is decoded and saved
 * again as a new JPEG on the server, which removes all of its metadata
 * (such as the GPS location), before it is stored.
 */
export async function uploadRecipePhotoAction(
  recipeId: string,
  formData: FormData,
): Promise<PhotoActionState> {
  // getUser, not getClaims: the photo is processed on the server before the
  // data handler checks the user again, so a logged-out session must not pass.
  const user = await getVerifiedUser();
  if (!user) redirect("/auth/signout");

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Please choose a photo." };
  }
  if (file.size > PHOTO_MAX_BYTES) {
    return { error: PHOTO_TOO_LARGE_MESSAGE };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = detectFileType(bytes);
  if (!type || type === "application/pdf") {
    return { error: PHOTO_WRONG_TYPE_MESSAGE };
  }

  // Test runs (local dev server only) do not count towards the limit.
  if (!(await isTestSubstituteOn())) {
    const recent = recentPhotoUploads(user.id);
    if (recent.length >= PHOTO_WINDOW_LIMIT) {
      return { error: "You have uploaded a lot of photos in the last hour. Please try again later." };
    }
    photoUploadTimes.set(user.id, [...recent, Date.now()]);
  }

  let cleaned: Uint8Array;
  try {
    cleaned = await stripAndResizePhoto(bytes);
  } catch (error) {
    if (error instanceof UnreadablePhotoError) {
      return { error: "This photo could not be read. Please try another one." };
    }
    throw error;
  }

  let result;
  try {
    result = await addRecipePhoto(recipeId, cleaned);
  } catch (error) {
    if (error instanceof NotSignedInError) redirect("/auth/signout");
    return { error: "The photo could not be saved. Please try again." };
  }
  if (!result.ok) {
    if (result.reason === "limitReached") return { error: PHOTO_LIMIT_MESSAGE };
    if (result.reason === "conflict") return { error: "The photos just changed. Please try again." };
    return { error: "This recipe could not be found." };
  }

  revalidatePath(`/recipes/${recipeId}/edit`);
  revalidatePath(`/recipes/${recipeId}`);
  return {};
}

export async function removeRecipePhotoAction(
  recipeId: string,
  photoId: string,
): Promise<PhotoActionState> {
  let removed;
  try {
    removed = await removeRecipePhoto(recipeId, photoId);
  } catch (error) {
    if (error instanceof NotSignedInError) redirect("/auth/signout");
    return { error: "The photo could not be removed. Please try again." };
  }
  if (!removed) return { error: "This photo could not be found. Please reload the page." };

  revalidatePath(`/recipes/${recipeId}/edit`);
  revalidatePath(`/recipes/${recipeId}`);
  return {};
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
 * Reads a recipe from an uploaded photo or PDF and returns it for the user
 * to review. Nothing is saved here: the file stays in memory for this request
 * only, and the recipe is saved later through createRecipeAction.
 * Photos are re-encoded on the server first, so no metadata (such as the GPS
 * location) is sent to the model. PDFs are sent as they were uploaded.
 */
export async function importRecipeAction(formData: FormData): Promise<ImportRecipeState> {
  // getUser, not getClaims: the import calls the paid AI model without
  // touching the database, so a logged-out session must not pass this check.
  const user = await getVerifiedUser();
  if (!user) redirect("/auth/signout");

  // The limit is checked before the file is read or re-encoded, so a user
  // over the limit cannot make the server do that work either.
  // Test runs (fake AI, local dev server only) do not count towards the limit.
  const countsTowardsLimit = !(await isTestSubstituteOn());
  if (countsTowardsLimit && recentImports(user.id).length >= IMPORT_WINDOW_LIMIT) {
    return { error: "You have imported a lot of recipes in the last hour. Please try again later." };
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: IMPORT_NO_FILE_MESSAGE };
  }
  if (file.size > IMPORT_MAX_BYTES) {
    return { error: IMPORT_TOO_LARGE_MESSAGE };
  }

  const uploaded = new Uint8Array(await file.arrayBuffer());
  const uploadedType = detectFileType(uploaded);
  if (!uploadedType) {
    return { error: "This file type is not supported. Please use a JPG, PNG, WebP or PDF." };
  }

  // Photos become a new, metadata-free JPEG, even if the browser step was
  // skipped or failed. PDFs are not changed.
  let bytes: Uint8Array = uploaded;
  let mimeType = uploadedType;
  if (uploadedType !== "application/pdf") {
    try {
      bytes = await stripAndResizePhoto(uploaded);
      mimeType = "image/jpeg";
    } catch (error) {
      if (error instanceof UnreadablePhotoError) {
        return { error: "This photo could not be read. Please try another file." };
      }
      throw error;
    }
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
