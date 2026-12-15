"use client";

import { useFormStatus } from "react-dom";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { deleteRecipeAction } from "@/app/recipes/actions";

/**
 * The dialog's red button. A plain submit button (not AlertDialogAction), so
 * the dialog stays open with a spinner until the server action has finished
 * and redirected, instead of closing and unmounting the form mid-submit.
 */
function ConfirmDeleteButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="destructive" disabled={pending} className="w-full sm:w-auto">
      {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
      {pending ? "Deleting…" : "Delete"}
    </Button>
  );
}

function CancelButton() {
  const { pending } = useFormStatus();
  return (
    <AlertDialogCancel disabled={pending} className="w-full sm:w-auto">
      Cancel
    </AlertDialogCancel>
  );
}

/** Asks for confirmation in a dialog, then deletes through the server action. */
export function DeleteRecipeButton({ id, title }: { id: string; title: string }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Delete ${title}`}
          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form action={deleteRecipeAction.bind(null, id)} className="grid gap-4">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete recipe?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-medium text-foreground">&ldquo;{title}&rdquo;</span> will be
              deleted permanently, including its photos. This can&rsquo;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <CancelButton />
            <ConfirmDeleteButton />
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
