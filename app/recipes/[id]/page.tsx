import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CloseRecipeButton } from "@/components/close-recipe-button";
import { FavouriteButton } from "@/components/favourite-button";
import { RecipePhotoGallery } from "@/components/recipe-photo-gallery";
import { RecipeTagList } from "@/components/recipe-tags";
import { getRecipe, NotSignedInError } from "@/lib/recipes";

// Read-only view of one recipe.
// Protected by app/recipes/layout.tsx (server-side user check) and the proxy.
// All text is rendered as plain text through JSX, never as HTML.
type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
};

async function RecipeView({ params, searchParams }: PageProps) {
  const { id } = await params;
  // Only known values are used, so the link can't send anyone elsewhere.
  const { from } = await searchParams;
  const fromFavourites = from === "favourites";
  const closeHref = fromFavourites ? "/favourites" : "/recipes";

  let recipe;
  try {
    recipe = await getRecipe(id);
  } catch (error) {
    if (error instanceof NotSignedInError) redirect("/auth/signout");
    throw error;
  }

  // Missing, malformed and other users' ids all look the same.
  if (!recipe) notFound();

  return (
    <article className="flex flex-col gap-8 rounded-xl border bg-card p-5 shadow-sm sm:p-8">
      <header className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-3">
          <h1 className="text-2xl leading-tight break-words sm:text-3xl">{recipe.title}</h1>
          {/* Each tag opens the recipe list filtered by it. */}
          <RecipeTagList tags={recipe.tags} linked />
        </div>
        <div className="-mr-2 -mt-1 flex shrink-0 gap-1">
          <FavouriteButton id={recipe.id} title={recipe.title} isFavourite={recipe.isFavourite} />
          {/* Opened from Favourites: reading only, no edit. */}
          {!fromFavourites && (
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
          )}
          <CloseRecipeButton href={closeHref} />
        </div>
      </header>

      <RecipePhotoGallery photos={recipe.photos} />

      <section aria-labelledby="ingredients-heading" className="flex flex-col gap-2">
        <h2 id="ingredients-heading" className="text-lg font-semibold">
          Ingredients
        </h2>
        <p className="whitespace-pre-wrap break-words leading-relaxed">{recipe.ingredients}</p>
      </section>

      <section aria-labelledby="instructions-heading" className="flex flex-col gap-2">
        <h2 id="instructions-heading" className="text-lg font-semibold">
          Instructions
        </h2>
        <p className="whitespace-pre-wrap break-words leading-relaxed">{recipe.instructions}</p>
      </section>
    </article>
  );
}

function RecipeViewSkeleton() {
  return (
    <div className="flex flex-col gap-6 rounded-xl border bg-card p-5 shadow-sm sm:p-8" aria-busy="true">
      <span className="sr-only">Loading recipe…</span>
      <div className="h-8 w-1/2 animate-pulse rounded bg-muted" />
      <div className="h-4 w-1/4 animate-pulse rounded bg-muted" />
      <div className="h-24 animate-pulse rounded bg-muted" />
      <div className="h-4 w-1/4 animate-pulse rounded bg-muted" />
      <div className="h-32 animate-pulse rounded bg-muted" />
    </div>
  );
}

export default function RecipePage({ params, searchParams }: PageProps) {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <Suspense fallback={<RecipeViewSkeleton />}>
        <RecipeView params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
