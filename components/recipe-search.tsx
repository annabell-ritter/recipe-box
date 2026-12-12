"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { recipesHref, type RecipeTag } from "@/lib/recipe-tags";

/** How long to wait after the last keystroke before searching. */
const SEARCH_DELAY_MS = 300;
/** Matches SEARCH_MAX_LENGTH in lib/recipes.ts (server-only, so not imported). */
const SEARCH_MAX_LENGTH = 100;

type RecipeSearchProps = {
  /** The search term from the URL (?q=). */
  query: string;
  /** The tag filter from the URL (?tag=), kept when the search changes. */
  tags: RecipeTag[];
};

/**
 * The search box above the recipe list. It only updates ?q= in the URL; the
 * page searches on the server through lib/recipes.ts.
 */
export function RecipeSearch({ query, tags }: RecipeSearchProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [value, setValue] = useState(query);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The last term this box put in the URL. When the URL changes another way
  // (back button, "Clear search" link), the box shows that term instead.
  const lastPushed = useRef(query);

  useEffect(() => {
    if (query !== lastPushed.current) {
      lastPushed.current = query;
      setValue(query);
    }
  }, [query]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function search(text: string) {
    if (timer.current) clearTimeout(timer.current);
    const term = text.trim();
    if (term === lastPushed.current) return;
    lastPushed.current = term;
    router.replace(recipesHref({ search: term, tags }, pathname), { scroll: false });
  }

  function onChange(text: string) {
    setValue(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => search(text), SEARCH_DELAY_MS);
  }

  return (
    <form
      role="search"
      className="relative"
      onSubmit={(e) => {
        e.preventDefault();
        search(value);
      }}
    >
      <label htmlFor="recipe-search" className="sr-only">
        Search recipes
      </label>
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        id="recipe-search"
        // "text", not "search": the browser's own clear button would sit
        // next to ours.
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.preventDefault();
            setValue("");
            search("");
          }
        }}
        maxLength={SEARCH_MAX_LENGTH}
        placeholder="Search titles, ingredients, steps and tags…"
        className="h-10 pr-10 pl-9"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            setValue("");
            search("");
          }}
          className="absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </form>
  );
}
