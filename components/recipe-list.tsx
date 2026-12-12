import Link from "next/link";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DeleteRecipeButton } from "@/components/delete-recipe-button";
import { FavouriteButton } from "@/components/favourite-button";
import { RecipeTagList } from "@/components/recipe-tags";
import type { RecipeSummary } from "@/lib/recipes";

type RecipeListProps = {
  recipes: RecipeSummary[];
  /**
   * Set on the Favourites page: closing a recipe returns there, and the
   * cards only open the reading view (heart only, no edit or delete).
   */
  from?: "favourites";
};

/**
 * The recipe cards, used by the recipe list and the Favourites page.
 * All text is rendered as plain text through JSX, never as HTML.
 */
export function RecipeList({ recipes, from }: RecipeListProps) {
  const query = from ? `?from=${from}` : "";
  const readOnly = from === "favourites";

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {recipes.length} {recipes.length === 1 ? "recipe" : "recipes"}
      </p>
      <ul className="flex flex-col gap-3" aria-label="Recipes">
        {recipes.map((recipe) => (
          <li
            key={recipe.id}
            className="group relative flex items-start justify-between gap-4 rounded-xl border bg-card p-5 shadow-sm transition hover:border-primary/30 hover:shadow-md"
          >
            <div className="min-w-0">
              <h2 className="text-lg font-semibold leading-snug break-words">
                {/* The link stretches over the whole card (after:inset-0), so
                    a click anywhere opens the reading view. The buttons
                    sit above it (z-10), outside the link. */}
                <Link
                  href={`/recipes/${recipe.id}${query}`}
                  className="outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring"
                >
                  {recipe.title}
                </Link>
              </h2>
              {recipe.ingredientsPreview && (
                <p className="mt-1 line-clamp-2 text-sm text-muted-foreground break-words">
                  {recipe.ingredientsPreview}
                </p>
              )}
              <RecipeTagList tags={recipe.tags} className="mt-2" />
            </div>
            <div className="relative z-10 -mr-2 -mt-1 flex shrink-0 gap-1">
              <FavouriteButton
                id={recipe.id}
                title={recipe.title}
                isFavourite={recipe.isFavourite}
              />
              {!readOnly && (
                <>
                  <Button
                    asChild
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <Link href={`/recipes/${recipe.id}/edit`} aria-label={`Edit ${recipe.title}`}>
                      <Pencil aria-hidden="true" />
                    </Link>
                  </Button>
                  <DeleteRecipeButton id={recipe.id} title={recipe.title} />
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Placeholder cards while a list loads. */
export function RecipeListSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <span className="sr-only">Loading recipes…</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="rounded-xl border bg-card p-5 shadow-sm">
          <div className="h-5 w-1/3 animate-pulse rounded bg-muted" />
          <div className="mt-3 h-4 w-2/3 animate-pulse rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}
