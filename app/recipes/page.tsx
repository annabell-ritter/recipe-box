import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChefHat, FileUp, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HeadingIcon } from "@/components/heading-icon";
import { RecipeList, RecipeListSkeleton } from "@/components/recipe-list";
import { listRecipes, NotSignedInError } from "@/lib/recipes";

// Recipe data comes only from the central handler (lib/recipes.ts).
// All text is rendered as plain text through JSX, never as HTML.
async function UserRecipes() {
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

  return <RecipeList recipes={recipes} />;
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
        <UserRecipes />
      </Suspense>
    </div>
  );
}
