"use client";

import { useState } from "react";
import {
  Camera,
  ChefHat,
  CircleHelp,
  MessageCircle,
  Tags,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { markOnboardingSeenAction } from "@/app/actions/onboarding";
import { cn } from "@/lib/utils";

const STEPS: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: ChefHat,
    title: "Your private recipe box",
    text: "Save recipes with ingredients, steps and up to 5 photos. Only you can see them.",
  },
  {
    icon: Camera,
    title: "Import from a photo or PDF",
    text: "The AI reads it and fills in the recipe form for you to check before saving. The file itself isn’t stored.",
  },
  {
    icon: MessageCircle,
    title: "Ask the chat",
    text: "Ask cooking questions. The chat answers from your own recipes where they fit. You can also speak your question: AI turns it into text, and the recording isn’t stored.",
  },
  {
    icon: Tags,
    title: "Tags, search & favourites",
    text: "Filter your recipes by tags, search them by keyword, and tap the heart to keep favourites in one place.",
  },
];

// Remembers which user closed the dialog in this tab, until the next full
// page load. Each section (recipes, chat, favourites) renders its own header,
// so moving to another section right after closing could otherwise reopen the
// dialog before the "seen" save has reached the server. It stores the user id,
// not just "closed": login and logout do not reload the page, so another
// account signing in in the same tab must still get its own dialog.
let closedForUserId: string | null = null;

/**
 * The "How it works" button in the header and the welcome dialog it opens.
 * The dialog also opens by itself once per account (`showOnStart`, decided on
 * the server from the user's metadata). Closing it that first time saves
 * "seen"; reopening it with the button saves nothing.
 */
export function Onboarding({ userId, showOnStart }: { userId: string; showOnStart: boolean }) {
  const [open, setOpen] = useState(showOnStart && closedForUserId !== userId);
  const [step, setStep] = useState(0);
  const [needsSave, setNeedsSave] = useState(showOnStart);

  function openDialog() {
    setStep(0);
    setOpen(true);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next || !needsSave) return;
    closedForUserId = userId;
    setNeedsSave(false);
    // If the save fails, the dialog simply opens again on the next visit.
    markOnboardingSeenAction().catch(() => {});
  }

  const current = STEPS[step];
  const Icon = current.icon;
  const isLast = step === STEPS.length - 1;

  return (
    <>
      <Button variant="ghost" size="sm" onClick={openDialog} className="px-2 sm:px-3">
        <CircleHelp aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">How it works</span>
      </Button>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="justify-items-center gap-0 pt-10 text-center">
          <span
            aria-hidden="true"
            className="flex size-12 items-center justify-center rounded-full bg-secondary text-secondary-foreground"
          >
            <Icon className="size-6" />
          </span>
          <DialogTitle className="mt-4">{current.title}</DialogTitle>
          <DialogDescription className="mt-2 max-w-xs">{current.text}</DialogDescription>

          <p className="sr-only" aria-live="polite">
            Step {step + 1} of {STEPS.length}
          </p>
          <div aria-hidden="true" className="mt-6 flex gap-2">
            {STEPS.map((s, i) => (
              <span
                key={s.title}
                className={cn(
                  "size-2 rounded-full transition-colors",
                  i === step ? "bg-primary" : "bg-muted-foreground/30",
                )}
              />
            ))}
          </div>

          <div className="mt-6 flex w-full items-center justify-between gap-2">
            <Button variant="ghost" onClick={() => handleOpenChange(false)}>
              Skip
            </Button>
            <div className="flex gap-2">
              {step > 0 && (
                <Button variant="outline" onClick={() => setStep(step - 1)}>
                  Back
                </Button>
              )}
              {isLast ? (
                <Button onClick={() => handleOpenChange(false)}>Get started</Button>
              ) : (
                <Button onClick={() => setStep(step + 1)}>Next</Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
