import type { RecipePhoto } from "@/lib/recipes";

/** Read-only photo gallery for the recipe reading view. */
export function RecipePhotoGallery({ photos }: { photos: RecipePhoto[] }) {
  if (photos.length === 0) return null;

  return (
    <ul aria-label="Photos" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {photos.map((photo, index) => (
        <li key={photo.id} className="overflow-hidden rounded-lg border bg-muted">
          {/* Signed Supabase Storage URLs that expire; next/image would cache them. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photo.url}
            alt={`Photo ${index + 1}`}
            className="aspect-square w-full object-cover"
          />
        </li>
      ))}
    </ul>
  );
}
