"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { FileUp, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RecipeForm } from "@/components/recipe-form";
import {
  createRecipeAction,
  importRecipeAction,
  type ImportRecipeState,
} from "@/app/recipes/actions";
import {
  IMPORT_ACCEPTED_TYPES,
  IMPORT_IMAGE_MAX_SIDE,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_MB,
  IMPORT_NO_FILE_MESSAGE,
  IMPORT_TOO_LARGE_MESSAGE,
} from "@/lib/import-limits";
import { prepareImageForUpload } from "@/lib/prepare-image";

type RecipeImportProps = {
  /** Which AI model reads the file, shown before upload for transparency. */
  modelLabel: string;
};

/**
 * The two real steps of an import, shown while it runs: the browser shrinks
 * a photo first, then the AI reads the file. There is no percentage, because
 * the model call does not report progress.
 */
type Step = "preparing" | "reading";

const STEP_TEXT: Record<Step, string> = {
  preparing: "Preparing your photo…",
  reading: "AI is reading your recipe…",
};

export function RecipeImport({ modelLabel }: RecipeImportProps) {
  const [result, setResult] = useState<ImportRecipeState>({});
  const [step, setStep] = useState<Step>("reading");
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const original = new FormData(event.currentTarget).get("file");
    if (!(original instanceof File) || original.size === 0) {
      setResult({ error: IMPORT_NO_FILE_MESSAGE });
      return;
    }

    // PDFs are sent as they are, so only photos have a preparing step.
    setStep(original.type.startsWith("image/") ? "preparing" : "reading");
    startTransition(async () => {
      const file = await prepareImageForUpload(original, IMPORT_IMAGE_MAX_SIDE);
      if (file.size > IMPORT_MAX_BYTES) {
        setResult({ error: IMPORT_TOO_LARGE_MESSAGE });
        return;
      }
      const formData = new FormData();
      formData.set("file", file);
      setStep("reading");
      setResult(await importRecipeAction(formData));
    });
  }

  if (result.extracted) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 rounded-xl border bg-card/50 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-muted-foreground">
            Check what the AI read, fix anything that&apos;s off, then save.
          </p>
          <Button variant="outline" size="sm" onClick={() => setResult({})}>
            Try another file
          </Button>
        </div>
        <RecipeForm
          action={createRecipeAction}
          submitLabel="Save recipe"
          initialValues={result.extracted}
        />
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-6 rounded-xl border bg-card p-5 shadow-sm sm:p-8"
      noValidate
    >
      {result.error && (
        <p role="alert" className="text-sm text-destructive">
          {result.error}
        </p>
      )}

      <div className="grid gap-2">
        <Label htmlFor="file">Photo or PDF of a recipe</Label>
        <Input
          id="file"
          name="file"
          type="file"
          accept={IMPORT_ACCEPTED_TYPES.join(",")}
          disabled={isPending}
          aria-describedby="file-hint"
        />
        <p id="file-hint" className="text-sm text-muted-foreground">
          JPG, PNG, WebP or PDF, up to {IMPORT_MAX_MB} MB. German and English recipes work. The recipe
          is read by {modelLabel}, an AI model, via OpenRouter. AI can make mistakes, so check the
          result before saving. The file is never stored. Photo location and camera details are removed first; PDFs
          are sent as they are.
        </p>
      </div>

      {isPending && (
        <div className="flex flex-col gap-2">
          <p role="status" className="text-sm">
            {STEP_TEXT[step]}
            {step === "reading" && (
              <span className="text-muted-foreground"> This can take a minute.</span>
            )}
          </p>
          {/* No movement for visitors who prefer reduced motion; the text
              above still says what is happening. */}
          <div
            aria-hidden="true"
            className="h-1 overflow-hidden rounded-full bg-secondary motion-reduce:hidden"
          >
            <div className="h-full w-2/5 animate-progress-slide rounded-full bg-primary" />
          </div>
        </div>
      )}

      <div className="flex items-center justify-end gap-2 border-t pt-6">
        <Button asChild variant="ghost">
          <Link href="/recipes">Cancel</Link>
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? (
            <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
          ) : (
            <FileUp aria-hidden="true" />
          )}
          {isPending ? "Reading your recipe…" : "Read recipe"}
        </Button>
      </div>
    </form>
  );
}
