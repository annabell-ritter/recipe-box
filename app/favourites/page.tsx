import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Heart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HeadingIcon } from "@/components/heading-icon";
import { RecipeList, RecipeListSkeleton } from "@/components/recipe-list";
import { listRecipes, NotSignedInError } from "@/lib/recipes";

// The signed-in user's favourite recipes.
// Protected by app/favourites/layout.tsx (server-side user check) and the proxy.
// Recipe data comes only from the central handler (lib/recipes.ts).
async function FavouriteRecipes() {
  let recipes;
  try {
    recipes = await listRecipes({ favouritesOnly: true });
  } catch (error) {
    if (error instanceof NotSignedInError) redirect("/auth/signout");
    throw error;
  }

  if (recipes.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-dashed bg-card/50 px-6 py-14 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
          <Heart className="size-6" aria-hidden="true" />
        </span>
        <p className="mt-4 font-semibold">No favourites yet</p>
        <p className="mt-1 max-w-xs text-sm text-muted-foreground">
          Tap the heart on a recipe to keep it here.
        </p>
        <Button asChild variant="outline" className="mt-6">
          <Link href="/recipes">Go to your recipes</Link>
        </Button>
      </div>
    );
  }

  return <RecipeList recipes={recipes} from="favourites" />;
}

export default function FavouritesPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="group flex min-w-0 items-center gap-3">
        <HeadingIcon variant="favourites" />
        <div>
          <h1 className="text-2xl leading-tight sm:text-3xl">Favourites</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            The recipes you come back to most.
          </p>
        </div>
      </div>
      <Suspense fallback={<RecipeListSkeleton />}>
        <FavouriteRecipes />
      </Suspense>
    </div>
  );
}
