"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Heart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setFavouriteAction } from "@/app/recipes/actions";
import { cn } from "@/lib/utils";

type FavouriteButtonProps = {
  id: string;
  title: string;
  isFavourite: boolean;
};

/**
 * Heart toggle for one recipe. It fills at once (optimistic) and falls back
 * to the saved state if the server could not store the change.
 */
export function FavouriteButton({ id, title, isFavourite }: FavouriteButtonProps) {
  const [optimistic, setOptimistic] = useOptimistic(isFavourite);
  const [, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  function toggle() {
    const next = !optimistic;
    setFailed(false);
    startTransition(async () => {
      setOptimistic(next);
      try {
        const { ok } = await setFavouriteAction(id, next);
        if (!ok) setFailed(true);
      } catch {
        setFailed(true);
      }
    });
  }

  const label = optimistic ? `Remove ${title} from favourites` : `Add ${title} to favourites`;

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={toggle}
        aria-pressed={optimistic}
        aria-label={label}
        title={failed ? "Could not save. Please try again." : undefined}
        className={cn(
          optimistic
            ? "text-rose-500 hover:bg-rose-500/10 hover:text-rose-600"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <Heart
          aria-hidden="true"
          className={cn(
            "transition-transform motion-safe:active:scale-90",
            optimistic && "fill-current",
          )}
        />
      </Button>
      <span role="status" className="sr-only">
        {failed ? `Could not update favourites for ${title}. Please try again.` : ""}
      </span>
    </>
  );
}
