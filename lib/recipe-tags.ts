/**
 * The fixed list of recipe tags. Plain constants (no Supabase), so both the
 * server (lib/recipes.ts) and client components can use them.
 *
 * The database accepts only these values (check constraint in
 * supabase/migrations/20261212200507_add_recipe_tags.sql): keep both in step.
 */
export const RECIPE_TAGS = [
  "vegan",
  "vegetarian",
  "meat",
  "fish-seafood",
  "high-protein",
  "sweet",
  "low-carb",
] as const;

export type RecipeTag = (typeof RECIPE_TAGS)[number];

export const RECIPE_TAG_LABELS: Record<RecipeTag, string> = {
  vegan: "Vegan",
  vegetarian: "Vegetarian",
  meat: "Meat",
  "fish-seafood": "Fish & Seafood",
  "high-protein": "High-Protein",
  sweet: "Sweet",
  "low-carb": "Low-Carb",
};

/**
 * The words the recipe search matches against each tag (lower case), in
 * English and German, so "vegetarisch" or "Fleisch" also find tagged recipes.
 */
const RECIPE_TAG_SEARCH_NAMES: Record<RecipeTag, string[]> = {
  vegan: ["vegan"],
  vegetarian: ["vegetarian", "veggie", "vegetarisch"],
  meat: ["meat", "fleisch"],
  "fish-seafood": ["fish & seafood", "seafood", "fisch", "meeresfrüchte"],
  "high-protein": ["high-protein", "high protein", "proteinreich", "eiweißreich", "eiweissreich"],
  sweet: ["sweet", "süß", "süss", "suess"],
  "low-carb": ["low-carb", "low carb", "kohlenhydratarm"],
};

/**
 * The tags whose English or German name contains the search term
 * (case-insensitive), e.g. "veg" → Vegan and Vegetarian, "fisch" → Fish &
 * Seafood. Used by the recipe search so a tagged recipe is found even when
 * its text never mentions the word.
 */
export function tagsMatchingSearch(term: string): RecipeTag[] {
  const needle = term.trim().toLowerCase();
  if (!needle) return [];
  return RECIPE_TAGS.filter((tag) =>
    RECIPE_TAG_SEARCH_NAMES[tag].some((name) => name.includes(needle)),
  );
}

/**
 * The tag line added to a recipe's embedding text, with every English and
 * German name, e.g. "Tags: vegetarian, veggie, vegetarisch". Empty without
 * tags. Changing it means recipes with tags must be embedded again.
 */
export function tagEmbeddingText(tags: readonly RecipeTag[]): string {
  if (tags.length === 0) return "";
  const names = tags.flatMap((tag) => [
    RECIPE_TAG_LABELS[tag].toLowerCase(),
    ...RECIPE_TAG_SEARCH_NAMES[tag],
  ]);
  return `Tags: ${[...new Set(names)].join(", ")}`;
}

/**
 * Finds links to the tag-filtered recipe list (/recipes?tag=vegan, also with
 * several tags) in chat replies. Only these exact app paths become links,
 * and only when every tag is known (see linkedRecipeTags).
 */
export const RECIPE_TAG_LINK_PATTERN = /\/recipes\?tag=[a-z-]+(?:&tag=[a-z-]+)*/g;

/** The tags in a /recipes?tag=… path, or null if any of them is unknown. */
export function linkedRecipeTags(path: string): RecipeTag[] | null {
  const given = [...path.matchAll(/tag=([a-z-]+)/g)].map((m) => m[1]);
  const tags = cleanTags(given);
  return given.length > 0 && tags.length === new Set(given).size ? tags : null;
}

/**
 * Only known tags, each once, in the order of RECIPE_TAGS. Accepts anything
 * (a form value, ?tag= from the URL), so unknown values never reach the
 * database.
 */
export function cleanTags(value: unknown): RecipeTag[] {
  const values = Array.isArray(value) ? value : [value];
  const given = new Set(values.filter((item): item is string => typeof item === "string"));
  return RECIPE_TAGS.filter((tag) => given.has(tag));
}

/** A recipe list URL with the search term and tag filter, e.g. /recipes?q=pasta&tag=vegan. */
export function recipesHref(
  { search = "", tags = [] }: { search?: string; tags?: readonly RecipeTag[] },
  pathname = "/recipes",
): string {
  // encodeURIComponent, not URLSearchParams: a space stays %20, as before.
  const params = [
    ...(search ? [`q=${encodeURIComponent(search)}`] : []),
    ...tags.map((tag) => `tag=${encodeURIComponent(tag)}`),
  ];
  return params.length > 0 ? `${pathname}?${params.join("&")}` : pathname;
}
