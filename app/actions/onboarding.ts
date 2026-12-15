"use server";

import { markOnboardingSeen } from "@/lib/onboarding";

/**
 * Called when the welcome dialog is closed for the first time. Takes no input:
 * it can only mark the signed-in user's own account as having seen it.
 */
export async function markOnboardingSeenAction(): Promise<{ ok: boolean }> {
  return { ok: await markOnboardingSeen() };
}
