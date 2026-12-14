import { BackLink } from "@/components/back-link";
import { HeadingIcon } from "@/components/heading-icon";
import { RecipeImport } from "@/components/recipe-import";
import { AI_MODEL_LABEL } from "@/lib/ai";

// Protected by app/recipes/layout.tsx (server-side user check) and the proxy.
export default function ImportRecipePage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <BackLink href="/recipes">Back to recipes</BackLink>
        <div className="group flex items-center gap-3">
          <HeadingIcon variant="edit" />
          <h1 className="text-2xl leading-tight sm:text-3xl">Import a recipe</h1>
        </div>
      </div>
      {/* Only the display name reaches the browser, never the API key. */}
      <RecipeImport modelLabel={AI_MODEL_LABEL} />
    </div>
  );
}
