"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Closes the reading view: back to the recipe list, or to the list the
 * recipe was opened from. Escape does the same.
 */
export function CloseRecipeButton({ href = "/recipes" }: { href?: string }) {
  const router = useRouter();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) router.push(href);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router, href]);

  return (
    <Button
      asChild
      variant="ghost"
      size="icon"
      className="text-muted-foreground hover:text-foreground"
    >
      <Link href={href} aria-label="Close recipe" title="Close (Esc)">
        <X aria-hidden="true" />
      </Link>
    </Button>
  );
}
