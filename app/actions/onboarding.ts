"use server";

import { getVerifiedUser } from "@/lib/auth";
import { markOnboardingSeen } from "@/lib/onboarding";

/**
 * Called when the welcome dialog is closed for the first time. Takes no input:
 * it can only mark the signed-in user's own account as having seen it.
 */
export async function markOnboardingSeenAction(): Promise<{ ok: boolean }> {
  // Checked here like every other action, instead of relying on Supabase Auth
  // to reject updateUser() for a signed-out caller. getUser, not getClaims, so
  // a token from a logged-out session does not pass. No redirect: the dialog
  // is just being closed, and it opens again on the next visit if this fails.
  const user = await getVerifiedUser();
  if (!user) return { ok: false };

  return { ok: await markOnboardingSeen() };
}
