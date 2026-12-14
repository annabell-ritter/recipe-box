"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RecipePhotos } from "@/components/recipe-photos";
import type { RecipeFormState } from "@/app/recipes/actions";
import type { RecipePhoto } from "@/lib/recipes";
import { RECIPE_TAG_LABELS, RECIPE_TAGS, type RecipeTag } from "@/lib/recipe-tags";

// Mirrors the server-side limits in lib/recipes.ts. The browser limits are
// only a convenience; the server validates every submission again.
const TITLE_MAX_LENGTH = 200;
const TEXT_MAX_LENGTH = 10_000;

type RecipeFormProps = {
  action: (state: RecipeFormState, formData: FormData) => Promise<RecipeFormState>;
  submitLabel: string;
  initialValues?: {
    title: string;
    ingredients: string;
    instructions: string;
    tags?: RecipeTag[];
  };
  /** An existing recipe's photos. Without it, the form says to save first. */
  photos?: { recipeId: string; photos: RecipePhoto[] };
};

export function RecipeForm({ action, submitLabel, initialValues, photos }: RecipeFormProps) {
  const [state, formAction, isPending] = useActionState(action, {});
  const [title, setTitle] = useState(initialValues?.title ?? "");
  const [ingredients, setIngredients] = useState(initialValues?.ingredients ?? "");
  const [instructions, setInstructions] = useState(initialValues?.instructions ?? "");
  // Controlled like the text fields, so the ticks survive a failed save.
  const [tags, setTags] = useState<RecipeTag[]>(initialValues?.tags ?? []);
  // The result whose title the user has changed since: the "title already
  // used" message disappears as soon as they type a new title.
  const [titleEditedSince, setTitleEditedSince] = useState<RecipeFormState | null>(null);

  function toggleTag(tag: RecipeTag, on: boolean) {
    setTags((current) =>
      RECIPE_TAGS.filter((t) => (t === tag ? on : current.includes(t))),
    );
  }

  const errors = state.fieldErrors ?? {};
  const duplicateTitle = titleEditedSince !== state ? state.duplicateTitle : undefined;
  const titleInvalid = Boolean(errors.title || duplicateTitle);

  return (
    <form
      action={formAction}
      className="flex flex-col gap-6 rounded-xl border bg-card p-5 shadow-sm sm:p-8"
      noValidate
    >
      {state.formError && (
        <p role="alert" className="text-sm text-destructive">
          {state.formError}
        </p>
      )}

      <div className="grid gap-2">
        <Label htmlFor="title">Title</Label>
        <Input
          id="title"
          name="title"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setTitleEditedSince(state);
          }}
          maxLength={TITLE_MAX_LENGTH}
          aria-required="true"
          aria-invalid={titleInvalid ? true : undefined}
          aria-describedby={titleInvalid ? "title-error" : undefined}
        />
        {errors.title ? (
          <p id="title-error" role="alert" className="text-sm text-destructive">
            {errors.title}
          </p>
        ) : (
          duplicateTitle && (
            <p id="title-error" role="alert" className="text-sm text-destructive">
              {duplicateTitle.of ? (
                <>
                  You already have a recipe called &ldquo;{duplicateTitle.of.title}&rdquo; (
                  <Link
                    href={`/recipes/${duplicateTitle.of.id}`}
                    target="_blank"
                    rel="noopener"
                    className="font-medium underline underline-offset-4"
                  >
                    open it in a new tab
                  </Link>
                  ). Please choose a different title.
                </>
              ) : (
                "You already have a recipe with this title. Please choose a different title."
              )}
            </p>
          )
        )}
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium leading-none">Tags</legend>
        <div className="flex flex-wrap gap-2">
          {RECIPE_TAGS.map((tag) => {
            const checked = tags.includes(tag);
            return (
              // A real checkbox inside a pill-shaped label: it is sent with
              // the form as tags=<tag> and works with the keyboard. It is
              // invisible but covers the whole pill, so it is never scrolled
              // under the sticky header and the whole pill is clickable.
              <label
                key={tag}
                className="relative inline-flex cursor-pointer items-center gap-1 rounded-full border bg-card px-3 py-1 text-sm transition-colors hover:bg-secondary has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
              >
                <input
                  type="checkbox"
                  name="tags"
                  value={tag}
                  checked={checked}
                  onChange={(e) => toggleTag(tag, e.target.checked)}
                  className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full opacity-0"
                />
                {checked && <Check className="size-3.5" aria-hidden="true" />}
                {RECIPE_TAG_LABELS[tag]}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-2">
        <Label htmlFor="ingredients">Ingredients</Label>
        <Textarea
          id="ingredients"
          name="ingredients"
          className="min-h-40"
          value={ingredients}
          onChange={(e) => setIngredients(e.target.value)}
          maxLength={TEXT_MAX_LENGTH}
          placeholder={"One ingredient per line, e.g.\n200 g flour\n2 eggs"}
          aria-invalid={errors.ingredients ? true : undefined}
          aria-describedby={errors.ingredients ? "ingredients-error" : undefined}
        />
        {errors.ingredients && (
          <p id="ingredients-error" role="alert" className="text-sm text-destructive">
            {errors.ingredients}
          </p>
        )}
      </div>

      <div className="grid gap-2">
        <Label htmlFor="instructions">Instructions</Label>
        <Textarea
          id="instructions"
          name="instructions"
          className="min-h-56"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          maxLength={TEXT_MAX_LENGTH}
          aria-invalid={errors.instructions ? true : undefined}
          placeholder="Describe the steps, one per line"
          aria-describedby={errors.instructions ? "instructions-error" : undefined}
        />
        {errors.instructions && (
          <p id="instructions-error" role="alert" className="text-sm text-destructive">
            {errors.instructions}
          </p>
        )}
      </div>

      {photos ? (
        <RecipePhotos recipeId={photos.recipeId} photos={photos.photos} />
      ) : (
        <p className="text-sm text-muted-foreground">
          Save the recipe first to add photos.
        </p>
      )}

      <div className="flex items-center justify-end gap-2 border-t pt-6">
        <Button asChild variant="ghost">
          <Link href="/recipes">Cancel</Link>
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? "Saving..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}
