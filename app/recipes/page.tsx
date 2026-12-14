import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChefHat, FileUp, MessageCircle, Plus, SearchX, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HeadingIcon } from "@/components/heading-icon";
import { RecipeList, RecipeListSkeleton } from "@/components/recipe-list";
import { RecipeSearch } from "@/components/recipe-search";
import { RecipeTagFilter } from "@/components/recipe-tags";
import { cleanSearchTerm, listRecipes, NotSignedInError } from "@/lib/recipes";
import { cleanTags, RECIPE_TAG_LABELS, recipesHref, type RecipeTag } from "@/lib/recipe-tags";

type RecipesPageProps = {
  // ?q=<term> shows only the recipes that contain the term; ?tag=<tag>
  // (repeatable) only the recipes that have all of those tags.
  searchParams: Promise<{ q?: string | string[]; tag?: string | string[] }>;
};

// Recipe data comes only from the central handler (lib/recipes.ts).
// All text is rendered as plain text through JSX, never as HTML.
async function UserRecipes({ search, tags }: { search: string; tags: RecipeTag[] }) {
  let recipes;
  try {
    recipes = await listRecipes({ search, tags });
  } catch (error) {
    if (error instanceof NotSignedInError) redirect("/auth/signout");
    throw error;
  }

  if (recipes.length === 0 && search) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-dashed bg-card/50 px-6 py-14 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
          <SearchX className="size-6" aria-hidden="true" />
        </span>
        <p className="mt-4 font-semibold break-words">No recipes match &ldquo;{search}&rdquo;</p>
        <p className="mt-1 max-w-xs text-sm text-muted-foreground">
          The search looks for these exact words. The chat can also find recipes by meaning,
          in German or English.
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <Button asChild>
            {/* Only fills in the chat's message box; nothing is sent until
                the user presses Send. */}
            <Link href={`/chat?ask=${encodeURIComponent(search)}`}>
              <MessageCircle aria-hidden="true" />
              Ask the chat
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/recipes">Show all recipes</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (recipes.length === 0 && tags.length > 0) {
    const names = tags.map((tag) => RECIPE_TAG_LABELS[tag]).join(" + ");
    return (
      <div className="flex flex-col items-center rounded-xl border border-dashed bg-card/50 px-6 py-14 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
          <Tags className="size-6" aria-hidden="true" />
        </span>
        <p className="mt-4 font-semibold">No recipes tagged {names}</p>
        <p className="mt-1 max-w-xs text-sm text-muted-foreground">
          {tags.length > 1
            ? "Only recipes with all of these tags are shown. Tags can be set when you edit a recipe."
            : "Tags can be set when you edit a recipe."}
        </p>
        <Button asChild variant="outline" className="mt-6">
          <Link href={recipesHref({})} scroll={false}>
            Clear tag filter
          </Link>
        </Button>
      </div>
    );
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

// Reads ?q= and ?tag= (inside Suspense, so the rest of the page can render
// first) and shows the search box and tag filter with the matching recipes.
// Unknown tags are dropped here and never reach the database.
async function SearchableRecipes({ searchParams }: RecipesPageProps) {
  const { q, tag } = await searchParams;
  const search = cleanSearchTerm(q);
  const tags = cleanTags(tag);

  return (
    <>
      <RecipeSearch query={search} tags={tags} />
      <RecipeTagFilter selected={tags} search={search} />
      {/* A new key shows the skeleton while a new search or filter loads. */}
      <Suspense key={recipesHref({ search, tags })} fallback={<RecipeListSkeleton />}>
        <UserRecipes search={search} tags={tags} />
      </Suspense>
    </>
  );
}

export default function RecipesPage(props: RecipesPageProps) {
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
      <div className="flex flex-col gap-4">
        <Suspense fallback={<RecipeListSkeleton />}>
          <SearchableRecipes {...props} />
        </Suspense>
      </div>
    </div>
  );
}
