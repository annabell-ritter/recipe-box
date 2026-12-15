import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

/**
 * Whether the user has seen the welcome dialog ("How it works") is stored in
 * their own Supabase Auth user metadata, so it follows the account across
 * devices. No table holds it.
 *
 * Users can edit their own metadata, so this flag must only ever decide
 * whether the welcome dialog opens by itself. Never use it for access or
 * security decisions.
 */
const SEEN_KEY = "onboarding_seen_at";

/**
 * Set by playwright.config.ts for every test, so the welcome dialog never
 * opens by itself and covers the page. Only the onboarding test removes it.
 * Honoured only on `npm run dev`, like the fake-AI cookie.
 */
export const SKIP_ONBOARDING_COOKIE = "e2e-skip-onboarding";

function hasSeen(metadata: unknown): boolean {
  return (
    typeof metadata === "object" &&
    metadata !== null &&
    typeof (metadata as Record<string, unknown>)[SEEN_KEY] === "string"
  );
}

/** True when the welcome dialog should open by itself for this user. */
export async function shouldShowOnboarding(): Promise<boolean> {
  if (process.env.NODE_ENV === "development") {
    const store = await cookies();
    if (store.get(SKIP_ONBOARDING_COOKIE)?.value === "1") return false;
  }

  const supabase = await createClient();

  // The sign-in token carries a copy of the metadata. If it already says
  // "seen", that is settled without asking Supabase.
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (!claims?.sub) return false;
  if (hasSeen(claims.user_metadata)) return false;

  // The copy in the token can be up to an hour old (until the token is
  // renewed), for example right after the dialog was closed here or on
  // another device. Ask Supabase for the current state before opening it.
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return false;
  return !hasSeen(data.user.user_metadata);
}

/**
 * Marks the welcome dialog as seen for the signed-in user. Supabase Auth only
 * lets a signed-in user update their own account, so no other account can be
 * changed. Returns false if nobody is signed in or the save failed; the
 * dialog then simply opens again on the next visit.
 */
export async function markOnboardingSeen(): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({
    data: { [SEEN_KEY]: new Date().toISOString() },
  });
  return !error;
}
