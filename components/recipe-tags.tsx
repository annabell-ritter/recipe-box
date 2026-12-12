import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  RECIPE_TAG_LABELS,
  RECIPE_TAGS,
  recipesHref,
  type RecipeTag,
} from "@/lib/recipe-tags";

const BADGE_CLASS =
  "inline-flex items-center rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground";

/**
 * A recipe's tags as small badges. With `linked`, each badge opens the recipe
 * list filtered by that tag (used in the reading view; the list cards keep
 * plain badges so a tap anywhere on a card still opens the recipe).
 */
export function RecipeTagList({
  tags,
  linked = false,
  className,
}: {
  tags: RecipeTag[];
  linked?: boolean;
  className?: string;
}) {
  if (tags.length === 0) return null;

  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)} aria-label="Tags">
      {tags.map((tag) => (
        <li key={tag}>
          {linked ? (
            <Link
              href={recipesHref({ tags: [tag] })}
              className={cn(
                BADGE_CLASS,
                "transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              )}
            >
              {RECIPE_TAG_LABELS[tag]}
            </Link>
          ) : (
            <span className={BADGE_CLASS}>{RECIPE_TAG_LABELS[tag]}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

const CHIP_CLASS =
  "inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
const CHIP_ON = "border-primary bg-primary text-primary-foreground hover:bg-primary/90";
const CHIP_OFF = "bg-card text-foreground hover:bg-secondary";

/**
 * The tag filter above the recipe list: "All" plus one chip per tag. Each
 * chip is a link that adds or removes its tag in the URL (?tag=), keeping
 * the search term. The page filters on the server, so this needs no
 * JavaScript. A recipe must have every selected tag to be shown.
 */
export function RecipeTagFilter({
  selected,
  search,
}: {
  selected: RecipeTag[];
  search: string;
}) {
  return (
    <nav aria-label="Filter by tag">
      {/* Phones: one row that scrolls sideways. Wider screens: wraps. */}
      <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">
        <li>
          <Link
            href={recipesHref({ search })}
            scroll={false}
            aria-current={selected.length === 0 ? "true" : undefined}
            className={cn(CHIP_CLASS, selected.length === 0 ? CHIP_ON : CHIP_OFF)}
          >
            All
          </Link>
        </li>
        {RECIPE_TAGS.map((tag) => {
          const on = selected.includes(tag);
          const next = on ? selected.filter((t) => t !== tag) : [...selected, tag];
          return (
            <li key={tag}>
              <Link
                // Kept in the RECIPE_TAGS order, so the same filter has one URL.
                href={recipesHref({ search, tags: RECIPE_TAGS.filter((t) => next.includes(t)) })}
                scroll={false}
                aria-current={on ? "true" : undefined}
                className={cn(CHIP_CLASS, on ? CHIP_ON : CHIP_OFF)}
              >
                {on && <Check className="size-3.5" aria-hidden="true" />}
                {RECIPE_TAG_LABELS[tag]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
