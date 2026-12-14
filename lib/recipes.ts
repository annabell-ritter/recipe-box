import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/database.types";
import { embedText, embedTexts } from "@/lib/ai";
import { PHOTO_MAX_PER_RECIPE } from "@/lib/photo-limits";
import {
  cleanTags,
  tagEmbeddingText,
  tagsMatchingSearch,
  type RecipeTag,
} from "@/lib/recipe-tags";

/**
 * Central data handler for recipes.
 *
 * This is the ONLY module that talks to the `recipes` table and to the
 * `recipe-photos` Storage bucket. Pages and components must call these
 * functions instead of querying Supabase.
 *
 * Every function:
 * - verifies the signed-in user on the server with getUser() and throws
 *   NotSignedInError if nobody is signed in;
 * - never accepts a user_id from the caller (the database sets user_id from
 *   the signed-in user on insert, and RLS limits every query to their rows);
 * - also filters by the verified user's id, as a second layer on top of RLS;
 * - returns only the fields the app needs, never raw database rows.
 */

export const TITLE_MAX_LENGTH = 200;
export const TEXT_MAX_LENGTH = 10_000;
export const PREVIEW_MAX_LENGTH = 100;

const SUMMARY_COLUMNS = "id, title, ingredients, created_at, is_favourite, tags";
const DETAIL_COLUMNS = "id, title, ingredients, instructions, created_at, is_favourite, tags";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RecipeSummary = {
  id: string;
  title: string;
  /** Ingredients on one line, cut to about 100 characters with "...". */
  ingredientsPreview: string;
  createdAt: string;
  isFavourite: boolean;
  tags: RecipeTag[];
};

export type Recipe = {
  id: string;
  title: string;
  ingredients: string;
  instructions: string;
  createdAt: string;
  isFavourite: boolean;
  tags: RecipeTag[];
};

/** A stored recipe photo: its id and a short-lived signed URL to show it. */
export type RecipePhoto = {
  id: string;
  url: string;
};

/** A recipe with its photos, for the edit page. */
export type RecipeWithPhotos = Recipe & { photos: RecipePhoto[] };

export type AddPhotoResult =
  | { ok: true }
  | { ok: false; reason: "notFound" | "limitReached" | "conflict" };

/** What a form sends. Values are checked, never trusted. */
export type RecipeInput = {
  title?: unknown;
  ingredients?: unknown;
  instructions?: unknown;
  /** Tag values; unknown ones are dropped (see cleanTags). */
  tags?: unknown;
};

export type RecipeFieldErrors = Partial<
  Record<"title" | "ingredients" | "instructions", string>
>;

export type SaveRecipeResult =
  | { ok: true; recipe: Recipe }
  | { ok: false; fieldErrors: RecipeFieldErrors }
  | { ok: false; notFound: true }
  /**
   * Another of the user's recipes already has this title; nothing was saved.
   * null if the database rule caught it but that recipe could not be found.
   */
  | { ok: false; duplicateOf: { id: string; title: string } | null };

/** A recipe from the user's collection, passed to the chat as context. */
export type ContextRecipe = {
  title: string;
  ingredients: string;
  instructions: string;
  tags: RecipeTag[];
};

/**
 * A search result: the recipe, whether it is one of the user's favourites,
 * and how close it is to the question (0 to 1).
 */
export type MatchedRecipe = ContextRecipe & { isFavourite: boolean; similarity: number };

// Recipe search for the chat (RAG). How many of the closest recipes to pass
// along, and how similar (0 to 1, cosine) a recipe must be to count as a
// match. The threshold is a starting value to tune with real recipes.
const CONTEXT_RECIPE_COUNT = 4;
const SIMILARITY_THRESHOLD = 0.3;

// Recipe photos live in the private bucket "recipe-photos" at
// {user_id}/{recipe_id}/{photo id}.jpg. Signed URLs to show them last 1 hour.
const PHOTO_URL_SECONDS = 60 * 60;

// How many recipes without an embedding one backfill call fills in.
const BACKFILL_BATCH_SIZE = 50;

// How much of a recipe's text is embedded. Enough to capture what the dish
// is, and safely below the embedding model's input limit.
const EMBEDDING_TEXT_MAX_LENGTH = 8_000;

export class NotSignedInError extends Error {
  constructor() {
    super("You must be signed in to do this.");
    this.name = "NotSignedInError";
  }
}

// ---------------------------------------------------------------------------
// Internal helpers (not exported)
// ---------------------------------------------------------------------------

type DetailRow = Pick<
  Tables<"recipes">,
  "id" | "title" | "ingredients" | "instructions" | "created_at" | "is_favourite" | "tags"
>;

type SummaryRow = Pick<
  DetailRow,
  "id" | "title" | "ingredients" | "created_at" | "is_favourite" | "tags"
>;

/** Server-side client plus the verified signed-in user's id. */
async function requireSignedIn() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    throw new NotSignedInError();
  }

  return { supabase, userId: data.user.id };
}

/** Joins the ingredient lines with ", " and shortens to PREVIEW_MAX_LENGTH. */
function previewOf(text: string): string {
  const oneLine = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join(", ");
  if (oneLine.length <= PREVIEW_MAX_LENGTH) return oneLine;
  return `${oneLine.slice(0, PREVIEW_MAX_LENGTH).trimEnd()}...`;
}

function toSummary(row: SummaryRow): RecipeSummary {
  return {
    id: row.id,
    title: row.title,
    ingredientsPreview: previewOf(row.ingredients),
    createdAt: row.created_at,
    isFavourite: row.is_favourite,
    tags: cleanTags(row.tags),
  };
}

function toRecipe(row: DetailRow): Recipe {
  return {
    id: row.id,
    title: row.title,
    ingredients: row.ingredients,
    instructions: row.instructions,
    createdAt: row.created_at,
    isFavourite: row.is_favourite,
    tags: cleanTags(row.tags),
  };
}

function isValidId(id: unknown): id is string {
  return typeof id === "string" && UUID_PATTERN.test(id);
}

/** Normalises line endings so length limits match what the user typed. */
function asText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\r\n/g, "\n") : "";
}

function validateInput(
  input: RecipeInput,
):
  | {
      ok: true;
      values: { title: string; ingredients: string; instructions: string; tags: RecipeTag[] };
    }
  | { ok: false; fieldErrors: RecipeFieldErrors } {
  const title = asText(input.title).trim();
  const ingredients = asText(input.ingredients).trim();
  const instructions = asText(input.instructions).trim();

  const fieldErrors: RecipeFieldErrors = {};

  if (title.length === 0) {
    fieldErrors.title = "Please enter a title.";
  } else if (title.length > TITLE_MAX_LENGTH) {
    fieldErrors.title = `The title can be at most ${TITLE_MAX_LENGTH} characters.`;
  }
  if (ingredients.length > TEXT_MAX_LENGTH) {
    fieldErrors.ingredients = `Ingredients can be at most ${TEXT_MAX_LENGTH} characters.`;
  }
  if (instructions.length > TEXT_MAX_LENGTH) {
    fieldErrors.instructions = `Instructions can be at most ${TEXT_MAX_LENGTH} characters.`;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors };
  }
  return { ok: true, values: { title, ingredients, instructions, tags: cleanTags(input.tags) } };
}

/** Logs the real database error on the server; callers get a generic one. */
function failed(action: string, error: unknown): never {
  console.error(`[recipes] ${action} failed:`, error);
  throw new Error(`Could not ${action}. Please try again.`);
}

/**
 * The text a recipe's embedding is made from: title, tag names (English and
 * German), ingredients, steps. Changing it means affected recipes must be
 * embedded again (set their embedding to null; the chat's backfill refills).
 */
function embeddingTextOf(values: ContextRecipe): string {
  return [values.title, tagEmbeddingText(values.tags), values.ingredients, values.instructions]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, EMBEDDING_TEXT_MAX_LENGTH);
}

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Stores one recipe's embedding, computing it first if none is given. Never
 * throws: if it fails, the recipe was still saved and simply stays out of
 * the chat's recipe search until embedMissingRecipes fills it in.
 */
async function storeEmbedding(
  supabase: ServerClient,
  userId: string,
  id: string,
  values: ContextRecipe,
  precomputed?: number[],
): Promise<boolean> {
  try {
    const embedding = precomputed ?? (await embedText(embeddingTextOf(values)));
    const { error } = await supabase
      .from("recipes")
      .update({ embedding: JSON.stringify(embedding) })
      .eq("id", id)
      .eq("user_id", userId);
    if (error) throw error;
    return true;
  } catch (error) {
    // Only the error type, never the recipe text or request details.
    console.error("[recipes] storing the embedding failed:", (error as Error)?.name);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Photo helpers (not exported)
// ---------------------------------------------------------------------------

/** The recipe photo bucket. The only place the bucket name is used. */
function photoBucket(supabase: ServerClient) {
  return supabase.storage.from("recipe-photos");
}

function photoFolder(userId: string, recipeId: string): string {
  return `${userId}/${recipeId}`;
}

function photoPath(userId: string, recipeId: string, photoId: string): string {
  return `${photoFolder(userId, recipeId)}/${photoId}.jpg`;
}

const PHOTO_FILE_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;

/**
 * Keeps only paths in this recipe's own folder, in the expected format.
 * photo_paths can be written by the user, so stored values are never used
 * for signing or deleting files without this check (the database checks the
 * same format, see 20261211140457_check_recipe_photo_paths.sql).
 */
function ownPhotoPaths(paths: string[], userId: string, recipeId: string): string[] {
  const prefix = `${photoFolder(userId, recipeId)}/`;
  return paths.filter(
    (path) => path.startsWith(prefix) && PHOTO_FILE_PATTERN.test(path.slice(prefix.length)),
  );
}

/** The photo id is the file name without ".jpg". */
function photoIdOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1).replace(/\.jpg$/, "");
}

/** A Postgres array literal, to match photo_paths exactly in an update. */
function arrayLiteral(paths: string[]): string {
  // Paths only ever contain hex digits, dashes, slashes and ".jpg".
  return `{${paths.join(",")}}`;
}

/** The photo paths of one of the user's recipes, or null if it isn't theirs. */
async function photoPathsOf(
  supabase: ServerClient,
  userId: string,
  recipeId: string,
): Promise<string[] | null> {
  const { data, error } = await supabase
    .from("recipes")
    .select("photo_paths")
    .eq("id", recipeId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) failed("load your recipe's photos", error);
  return data ? data.photo_paths : null;
}

/**
 * Replaces photo_paths, but only if it still equals `expected`. If another
 * upload or removal changed it in the meantime, nothing is written and false
 * is returned, so no photo is lost from the list.
 */
async function swapPhotoPaths(
  supabase: ServerClient,
  userId: string,
  recipeId: string,
  expected: string[],
  next: string[],
): Promise<boolean> {
  const { data, error } = await supabase
    .from("recipes")
    .update({ photo_paths: next })
    .eq("id", recipeId)
    .eq("user_id", userId)
    .filter("photo_paths", "eq", arrayLiteral(expected))
    .select("id");
  if (error) throw error;
  return (data ?? []).length > 0;
}

/** Removes files from the bucket. Never throws; failures are only logged. */
async function removePhotoFiles(supabase: ServerClient, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await photoBucket(supabase).remove(paths);
  if (error) console.error("[recipes] removing photo files failed:", error.name);
}

async function signedPhotos(supabase: ServerClient, paths: string[]): Promise<RecipePhoto[]> {
  if (paths.length === 0) return [];
  const { data, error } = await photoBucket(supabase).createSignedUrls(paths, PHOTO_URL_SECONDS);
  if (error) {
    console.error("[recipes] signing photo URLs failed:", error.name);
    return [];
  }
  return (data ?? []).flatMap((item) =>
    !item.error && item.path && item.signedUrl
      ? [{ id: photoIdOf(item.path), url: item.signedUrl }]
      : [],
  );
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Longest search term used; anything longer is cut. */
export const SEARCH_MAX_LENGTH = 100;

/** The search term as it is used: trimmed and cut to SEARCH_MAX_LENGTH. */
export function cleanSearchTerm(search: unknown): string {
  return typeof search === "string" ? search.trim().slice(0, SEARCH_MAX_LENGTH).trim() : "";
}

/**
 * A PostgREST `.or()` filter matching the term anywhere in the title,
 * ingredients or instructions (case-insensitive), or recipes with a tag whose
 * English or German name contains it (see tagsMatchingSearch). LIKE wildcards are escaped
 * so they match literally, and the value is double-quoted (with `\` and `"`
 * escaped) so characters like `,` `(` `)` cannot change the filter.
 * PostgREST turns every `*` into the wildcard `%` and cannot escape it, so a
 * typed `*` becomes `_` (exactly one character, which includes `*` itself).
 */
function searchFilter(term: string): string {
  const literal = term.replace(/[\\%_]/g, (char) => `\\${char}`).replaceAll("*", "_");
  const quoted = `"%${literal.replace(/[\\"]/g, (char) => `\\${char}`)}%"`;
  const filters = ["title", "ingredients", "instructions"].map(
    (column) => `${column}.ilike.${quoted}`,
  );
  // Tags come from the fixed list (letters and dashes only), never from
  // the typed term, so they need no escaping.
  const tags = tagsMatchingSearch(term);
  if (tags.length > 0) filters.push(`tags.ov.{${tags.join(",")}}`);
  return filters.join(",");
}

/**
 * The signed-in user's recipes (or only their favourites), newest first.
 * With `search`, only recipes whose title, ingredients or instructions
 * contain the term, or that have a tag matching it. With `tags`, only recipes that have all of those tags.
 */
export async function listRecipes(
  options: { favouritesOnly?: boolean; search?: string; tags?: unknown } = {},
): Promise<RecipeSummary[]> {
  const { supabase, userId } = await requireSignedIn();

  let query = supabase.from("recipes").select(SUMMARY_COLUMNS).eq("user_id", userId);
  if (options.favouritesOnly) query = query.eq("is_favourite", true);
  const term = cleanSearchTerm(options.search);
  if (term) query = query.or(searchFilter(term));
  const tags = cleanTags(options.tags);
  if (tags.length > 0) query = query.contains("tags", tags);

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });

  if (error) failed("load your recipes", error);
  return (data ?? []).map(toSummary);
}

/**
 * One of the signed-in user's recipes with its photos, or null if it doesn't
 * exist or isn't theirs.
 */
export async function getRecipe(id: string): Promise<RecipeWithPhotos | null> {
  const { supabase, userId } = await requireSignedIn();
  if (!isValidId(id)) return null;

  const { data, error } = await supabase
    .from("recipes")
    .select(`${DETAIL_COLUMNS}, photo_paths`)
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) failed("load this recipe", error);
  if (!data) return null;
  const paths = ownPhotoPaths(data.photo_paths, userId, data.id);
  return { ...toRecipe(data), photos: await signedPhotos(supabase, paths) };
}

/**
 * A title as the unique-title rule compares it: whitespace runs become one
 * space, trimmed, lower case. Mirrors the index recipes_unique_title_per_user
 * (migration 20261214191947_unique_recipe_titles.sql): keep both in step.
 */
function normalisedTitle(title: string): string {
  return title.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Postgres error code for a broken unique rule (recipes_unique_title_per_user). */
const UNIQUE_VIOLATION = "23505";

/**
 * Another of the user's recipes with the same title (see normalisedTitle),
 * or null. `ownId` is the recipe being edited, which never counts.
 *
 * The database finds candidates with a case-insensitive regular expression
 * (each word escaped, any whitespace between words), and the exact
 * comparison happens here. Characters other than letters, digits and
 * whitespace are escaped with a backslash, which makes them literal.
 */
async function recipeWithSameTitle(
  supabase: ServerClient,
  userId: string,
  title: string,
  ownId?: string,
): Promise<{ id: string; title: string } | null> {
  const words = normalisedTitle(title)
    .split(" ")
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, (char) => `\\${char}`));
  const pattern = `^\\s*${words.join("\\s+")}\\s*$`;

  let query = supabase
    .from("recipes")
    .select("id, title")
    .eq("user_id", userId)
    .filter("title", "imatch", pattern);
  if (ownId) query = query.neq("id", ownId);
  const { data, error } = await query.limit(10);

  if (error) failed("check your recipe titles", error);
  const wanted = normalisedTitle(title);
  return (data ?? []).find((row) => normalisedTitle(row.title) === wanted) ?? null;
}

/**
 * Creates a recipe owned by the signed-in user. If they already have a
 * recipe with the same title, nothing is saved and that recipe is returned
 * as `duplicateOf` (also enforced by the database, see recipeWithSameTitle).
 */
export async function createRecipe(input: RecipeInput): Promise<SaveRecipeResult> {
  const { supabase, userId } = await requireSignedIn();

  const validated = validateInput(input);
  if (!validated.ok) return validated;

  const existing = await recipeWithSameTitle(supabase, userId, validated.values.title);
  if (existing) return { ok: false, duplicateOf: existing };

  // user_id is deliberately not sent: the database default (auth.uid())
  // sets it, and the insert policy rejects any other value.
  const { data, error } = await supabase
    .from("recipes")
    .insert(validated.values)
    .select(DETAIL_COLUMNS)
    .single();

  // The check above passed but the database refused the title (e.g. two
  // saves at the same moment): report it like the check would have.
  if (error?.code === UNIQUE_VIOLATION) {
    const duplicate = await recipeWithSameTitle(supabase, userId, validated.values.title);
    return { ok: false, duplicateOf: duplicate };
  }
  if (error || !data) failed("save your recipe", error);
  await storeEmbedding(supabase, userId, data.id, validated.values);
  return { ok: true, recipe: toRecipe(data) };
}

/**
 * Updates one of the signed-in user's recipes. Like createRecipe, it refuses
 * a title that another of their recipes already has (`duplicateOf`). Keeping
 * the recipe's own title, or changing only its case, is fine.
 */
export async function updateRecipe(
  id: string,
  input: RecipeInput,
): Promise<SaveRecipeResult> {
  const { supabase, userId } = await requireSignedIn();
  if (!isValidId(id)) return { ok: false, notFound: true };

  const validated = validateInput(input);
  if (!validated.ok) return validated;

  const existing = await recipeWithSameTitle(supabase, userId, validated.values.title, id);
  if (existing) return { ok: false, duplicateOf: existing };

  // The old embedding describes the old text, so it is cleared in the same
  // update and then replaced. If the new one cannot be made, the recipe is
  // left without one rather than with a wrong one.
  const { data, error } = await supabase
    .from("recipes")
    .update({ ...validated.values, embedding: null })
    .eq("id", id)
    .eq("user_id", userId)
    .select(DETAIL_COLUMNS)
    .maybeSingle();

  if (error?.code === UNIQUE_VIOLATION) {
    const duplicate = await recipeWithSameTitle(supabase, userId, validated.values.title, id);
    return { ok: false, duplicateOf: duplicate };
  }
  if (error) failed("update your recipe", error);
  if (!data) return { ok: false, notFound: true };
  await storeEmbedding(supabase, userId, data.id, validated.values);
  return { ok: true, recipe: toRecipe(data) };
}

/** Deletes one of the signed-in user's recipes. Returns false if it wasn't found. */
export async function deleteRecipe(id: string): Promise<boolean> {
  const { supabase, userId } = await requireSignedIn();
  if (!isValidId(id)) return false;

  const { data, error } = await supabase
    .from("recipes")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .select("id, photo_paths");

  if (error) failed("delete your recipe", error);
  const deleted = (data ?? []).length > 0;

  // The recipe is gone; now remove its photos (best effort). Everything in
  // the recipe's folder is removed, which also catches files left over from
  // an upload that failed halfway.
  if (deleted) {
    const { data: files } = await photoBucket(supabase).list(photoFolder(userId, id), {
      limit: 100,
    });
    const paths = new Set(data!.flatMap((row) => ownPhotoPaths(row.photo_paths, userId, id)));
    for (const file of files ?? []) paths.add(`${photoFolder(userId, id)}/${file.name}`);
    await removePhotoFiles(supabase, [...paths]);
  }
  return deleted;
}

/**
 * Marks one of the signed-in user's recipes as a favourite, or unmarks it.
 * Only the flag changes (the embedding stays as it is). Returns false if the
 * recipe wasn't found or the value isn't a boolean.
 */
export async function setRecipeFavourite(id: string, favourite: unknown): Promise<boolean> {
  const { supabase, userId } = await requireSignedIn();
  if (!isValidId(id) || typeof favourite !== "boolean") return false;

  const { data, error } = await supabase
    .from("recipes")
    .update({ is_favourite: favourite })
    .eq("id", id)
    .eq("user_id", userId)
    .select("id");

  if (error) failed("update your favourites", error);
  return (data ?? []).length > 0;
}

/**
 * Adds an already cleaned-up JPEG (see lib/photo-processing.ts) to one of
 * the signed-in user's recipes. The file is uploaded first and then listed
 * on the recipe; if listing it fails, the file is removed again.
 */
export async function addRecipePhoto(
  recipeId: string,
  jpegBytes: Uint8Array,
): Promise<AddPhotoResult> {
  const { supabase, userId } = await requireSignedIn();
  if (!isValidId(recipeId)) return { ok: false, reason: "notFound" };

  const current = await photoPathsOf(supabase, userId, recipeId);
  if (!current) return { ok: false, reason: "notFound" };
  if (current.length >= PHOTO_MAX_PER_RECIPE) return { ok: false, reason: "limitReached" };

  const path = photoPath(userId, recipeId, crypto.randomUUID());
  const { error: uploadError } = await photoBucket(supabase).upload(path, jpegBytes, {
    contentType: "image/jpeg",
    upsert: false,
  });
  if (uploadError) failed("upload your photo", uploadError);

  try {
    const saved = await swapPhotoPaths(supabase, userId, recipeId, current, [...current, path]);
    if (!saved) {
      await removePhotoFiles(supabase, [path]);
      return { ok: false, reason: "conflict" };
    }
  } catch (error) {
    await removePhotoFiles(supabase, [path]);
    failed("save your photo", error);
  }
  return { ok: true };
}

/**
 * Removes one photo from one of the signed-in user's recipes. Returns false
 * if the recipe or photo wasn't found (or changed at the same moment).
 */
export async function removeRecipePhoto(recipeId: string, photoId: string): Promise<boolean> {
  const { supabase, userId } = await requireSignedIn();
  if (!isValidId(recipeId) || !isValidId(photoId)) return false;

  const current = await photoPathsOf(supabase, userId, recipeId);
  const path = photoPath(userId, recipeId, photoId);
  if (!current || !current.includes(path)) return false;

  let removed: boolean;
  try {
    removed = await swapPhotoPaths(
      supabase,
      userId,
      recipeId,
      current,
      current.filter((p) => p !== path),
    );
  } catch (error) {
    failed("remove your photo", error);
  }
  if (removed) await removePhotoFiles(supabase, [path]);
  return removed;
}

/**
 * The signed-in user's recipes closest in meaning to the search text, for
 * the chat (RAG). Only recipes above SIMILARITY_THRESHOLD are returned, best
 * match first; often the list is empty.
 */
export async function findRelevantRecipes(searchText: string): Promise<MatchedRecipe[]> {
  const { supabase, userId } = await requireSignedIn();

  const embedding = await embedText(searchText);
  // match_recipes runs as the signed-in user (security invoker), so RLS
  // applies, and it also filters by auth.uid() itself.
  // It MUST stay security invoker and keep its own auth.uid() filter. Like
  // the other queries in this file, the app also checks the owner itself:
  // recipes whose returned user_id is not the signed-in user are dropped
  // below, in case a migration ever makes the function security definer or
  // drops that filter.
  const { data, error } = await supabase.rpc("match_recipes", {
    query_embedding: JSON.stringify(embedding),
    match_count: CONTEXT_RECIPE_COUNT,
    min_similarity: SIMILARITY_THRESHOLD,
  });

  if (error) failed("search your recipes", error);

  const rows = data ?? [];
  const own = rows.filter((row) => row.user_id === userId);
  if (own.length !== rows.length) {
    // Should never happen. Log only the count, never recipe text or ids.
    console.error("Chat recipe search returned recipes of another user; they were dropped", {
      dropped: rows.length - own.length,
    });
  }
  return own.map((row) => ({
    title: row.title,
    ingredients: row.ingredients,
    instructions: row.instructions,
    tags: cleanTags(row.tags),
    isFavourite: row.is_favourite === true,
    similarity: row.similarity,
  }));
}

/**
 * Fills in embeddings for the signed-in user's recipes that have none yet
 * (recipes saved before the chat search existed, or whose embedding failed).
 * Handles up to BACKFILL_BATCH_SIZE per call with one embedding request and
 * returns how many it stored. When nothing is missing, it is one quick query.
 */
export async function embedMissingRecipes(): Promise<number> {
  const { supabase, userId } = await requireSignedIn();

  const { data, error } = await supabase
    .from("recipes")
    .select("id, title, ingredients, instructions, tags")
    .eq("user_id", userId)
    .is("embedding", null)
    .limit(BACKFILL_BATCH_SIZE);

  if (error) failed("find recipes to index", error);
  const rows = (data ?? []).map((row) => ({ ...row, tags: cleanTags(row.tags) }));
  if (rows.length === 0) return 0;

  const embeddings = await embedTexts(rows.map(embeddingTextOf));
  const results = await Promise.all(
    rows.map((row, i) => storeEmbedding(supabase, userId, row.id, row, embeddings[i])),
  );
  return results.filter(Boolean).length;
}
