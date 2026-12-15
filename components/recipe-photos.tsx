"use client";

import { useRef, useState, useTransition } from "react";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  removeRecipePhotoAction,
  uploadRecipePhotoAction,
} from "@/app/recipes/actions";
import {
  PHOTO_ACCEPT,
  PHOTO_MAX_BYTES,
  PHOTO_MAX_MB,
  PHOTO_MAX_PER_RECIPE,
  PHOTO_MAX_SIDE,
  PHOTO_TOO_LARGE_MESSAGE,
} from "@/lib/photo-limits";
import { prepareImageForUpload } from "@/lib/prepare-image";
import type { RecipePhoto } from "@/lib/recipes";

type RecipePhotosProps = {
  recipeId: string;
  photos: RecipePhoto[];
};

/**
 * The photo section of the edit form. Photos are uploaded and removed right
 * away, each in its own request, independent of the form's Save button.
 * The browser shrinks each photo and re-encodes it as JPEG first (which
 * drops its metadata); the server then strips it again before storing it.
 */
export function RecipePhotos({ recipeId, photos }: RecipePhotosProps) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [busy, setBusy] = useState<"upload" | string | null>(null);
  // The photo shown in the remove dialog. Kept after closing so the text
  // doesn't change while the dialog fades out.
  const [confirming, setConfirming] = useState<{ id: string; number: number } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const isFull = photos.length >= PHOTO_MAX_PER_RECIPE;

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const original = event.target.files?.[0];
    event.target.value = "";
    if (!original) return;

    setError(null);
    setBusy("upload");
    startTransition(async () => {
      const file = await prepareImageForUpload(original, PHOTO_MAX_SIDE);
      if (file.size > PHOTO_MAX_BYTES) {
        setError(PHOTO_TOO_LARGE_MESSAGE);
        setBusy(null);
        return;
      }
      const formData = new FormData();
      formData.set("photo", file);
      const result = await uploadRecipePhotoAction(recipeId, formData);
      if (result.error) setError(result.error);
      setBusy(null);
    });
  }

  function handleRemove(photoId: string) {
    setError(null);
    setBusy(photoId);
    startTransition(async () => {
      const result = await removeRecipePhotoAction(recipeId, photoId);
      if (result.error) setError(result.error);
      setBusy(null);
    });
  }

  return (
    <section className="grid gap-3" aria-labelledby="photos-heading">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="photos-heading" className="text-sm font-medium leading-none">
          Photos
        </h2>
        <span className="text-xs text-muted-foreground">
          {photos.length} of {PHOTO_MAX_PER_RECIPE}
        </span>
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {photos.length > 0 && (
        <ul aria-label="Recipe photos" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo, index) => (
            <li key={photo.id} className="group relative overflow-hidden rounded-lg border bg-muted">
              {/* Signed Supabase Storage URLs that expire; next/image would cache them. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.url}
                alt={`Recipe photo ${index + 1}`}
                className="aspect-square w-full object-cover"
              />
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="absolute right-2 top-2 h-8 w-8 shadow"
                onClick={() => {
                  setConfirming({ id: photo.id, number: index + 1 });
                  setConfirmOpen(true);
                }}
                disabled={isPending}
                aria-label={`Remove photo ${index + 1}`}
              >
                <X aria-hidden="true" />
              </Button>
              {busy === photo.id && (
                <span className="absolute inset-0 grid place-items-center bg-background/70 text-sm">
                  Removing…
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      <AlertDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove photo?</AlertDialogTitle>
            <AlertDialogDescription>
              Photo {confirming?.number} will be deleted from this recipe right away, without
              pressing Save. This can&rsquo;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="w-full sm:w-auto">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="w-full sm:w-auto"
              onClick={() => {
                if (confirming) handleRemove(confirming.id);
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {isFull ? (
        <p className="text-sm text-muted-foreground">
          This recipe has the maximum of {PHOTO_MAX_PER_RECIPE} photos. Remove one to add another.
        </p>
      ) : (
        <div className="grid gap-2">
          {/* No name attribute: the file is sent by its own request, never with the form. */}
          <input
            ref={inputRef}
            id="photo"
            type="file"
            accept={PHOTO_ACCEPT}
            className="sr-only"
            onChange={handleFileChange}
            disabled={isPending}
            aria-describedby="photo-hint"
          />
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => inputRef.current?.click()}
              disabled={isPending}
            >
              <ImagePlus aria-hidden="true" />
              {busy === "upload" ? "Uploading photo…" : "Add photo"}
            </Button>
            <Label htmlFor="photo" className="sr-only">
              Add photo
            </Label>
          </div>
          <p id="photo-hint" className="text-sm text-muted-foreground">
            JPG, PNG or WebP, up to {PHOTO_MAX_MB} MB. Location and camera details are removed
            before the photo is stored.
          </p>
        </div>
      )}
    </section>
  );
}
