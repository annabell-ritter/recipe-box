"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { FileUp } from "lucide-react";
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

/**
 * Shrinks a photo so its longest side is at most IMPORT_IMAGE_MAX_SIDE and
 * re-encodes it as JPEG. This keeps phone photos well under the upload limit
 * and drops their metadata (such as the location). PDFs are sent as they are.
 * Transparent areas are painted white, since JPEG has no transparency. If the
 * browser cannot decode or draw the image, the original file is used.
 */
async function prepareFile(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, IMPORT_IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    if (!blob) return file;
    return new File([blob], "recipe.jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export function RecipeImport() {
  const [result, setResult] = useState<ImportRecipeState>({});
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const original = new FormData(event.currentTarget).get("file");
    if (!(original instanceof File) || original.size === 0) {
      setResult({ error: IMPORT_NO_FILE_MESSAGE });
      return;
    }

    startTransition(async () => {
      const file = await prepareFile(original);
      if (file.size > IMPORT_MAX_BYTES) {
        setResult({ error: IMPORT_TOO_LARGE_MESSAGE });
        return;
      }
      const formData = new FormData();
      formData.set("file", file);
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
          JPG, PNG, WebP or PDF, up to {IMPORT_MAX_MB} MB. German and English recipes work. The file is
          only read, never stored.
        </p>
      </div>

      <div className="flex items-center justify-end gap-2 border-t pt-6">
        <Button asChild variant="ghost">
          <Link href="/recipes">Cancel</Link>
        </Button>
        <Button type="submit" disabled={isPending}>
          <FileUp aria-hidden="true" />
          {isPending ? "Reading your recipe…" : "Read recipe"}
        </Button>
      </div>
    </form>
  );
}
