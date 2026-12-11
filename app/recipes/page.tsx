import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChefHat, FileUp, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HeadingIcon } from "@/components/heading-icon";
import { DeleteRecipeButton } from "@/components/delete-recipe-button";
import { listRecipes, NotSignedInError } from "@/lib/recipes";

// Recipe data comes only from the central handler (lib/recipes.ts).
// All text is rendered as plain text through JSX, never as HTML.
async function RecipeList() {
  let recipes;
  try {
    recipes = await listRecipes();
  } catch (error) {
    if (error instanceof NotSignedInError) redirect("/auth/login");
    throw error;
  }

  if (recipes.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-dashed bg-card/50 px-6 py-14 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
          <ChefHat className="size-6" aria-hidden="true" />
        </span>
        <p className="mt-4 font-semibold">No recipes yet</p>
        <p className="mt-1 max-w-xs text-sm text-muted-foreground">
          Start your collection with a favourite dish. Only you can see your recipes.
        </p>
        <Button asChild className="mt-6">
          <Link href="/recipes/new">
            <Plus aria-hidden="true" />
            Add your first recipe
          </Link>
        </Button>
      </div>
    );
  }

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
                    a click anywhere opens the reading view. The edit and
                    delete buttons sit above it (z-10), outside the link. */}
                <Link
                  href={`/recipes/${recipe.id}`}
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
            </div>
            <div className="relative z-10 -mr-2 -mt-1 flex shrink-0 gap-1">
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
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RecipeListSkeleton() {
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

export default function RecipesPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-start justify-between gap-3 sm:items-center sm:gap-4">
        <div className="group flex min-w-0 items-center gap-3">
          <HeadingIcon variant="recipes" />
          <div>
            <h1 className="text-2xl leading-tight sm:text-3xl">Your recipes</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Everything you love to cook, in one place.
            </p>
          </div>
        </div>
        {/* Phone: stacked, "Import" on top and level with the heading (mt-1
            centres the 36px button on the 44px heading row). Wider screens:
            side by side. The same order everywhere, so the keyboard order matches. */}
        <div className="mt-1 flex shrink-0 flex-col gap-2 sm:mt-0 sm:flex-row">
          <Button asChild variant="outline" className="px-3 sm:px-4">
            <Link href="/recipes/import">
              <FileUp aria-hidden="true" />
              <span className="sm:hidden">Import</span>
              <span className="hidden sm:inline">Import photo/PDF</span>
            </Link>
          </Button>
          <Button asChild className="px-3 sm:px-4">
            <Link href="/recipes/new">
              <Plus aria-hidden="true" />
              New recipe
            </Link>
          </Button>
        </div>
      </div>
      <Suspense fallback={<RecipeListSkeleton />}>
        <RecipeList />
      </Suspense>
    </div>
  );
}
