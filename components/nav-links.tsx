"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const links: { href: string; label: string; icon?: LucideIcon }[] = [
  { href: "/recipes", label: "Recipes" },
  { href: "/chat", label: "Chat" },
  // On phones only the heart shows; the label stays for screen readers.
  { href: "/favourites", label: "Favourites", icon: Heart },
];

/** Main navigation; the link for the current section gets a filled pill. */
export function NavLinks() {
  const pathname = usePathname();

  return (
    <div className="flex items-center gap-1">
      {links.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
              active
                ? "bg-secondary text-secondary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {Icon ? (
              <>
                <Icon className="size-4" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">{label}</span>
              </>
            ) : (
              label
            )}
          </Link>
        );
      })}
    </div>
  );
}
