import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  email: string | null;
};

/**
 * Returns the signed-in user, verified on the server with Supabase Auth.
 * Signed-out visitors are sent to the login page. Never use getSession() here:
 * it reads the cookie without verifying it.
 */
export async function requireUser(): Promise<CurrentUser> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (error || !claims?.sub) {
    redirect("/auth/login");
  }

  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
  };
}

/** Like requireUser, but returns null instead of redirecting. */
export async function getOptionalUser(): Promise<CurrentUser | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (error || !claims?.sub) {
    return null;
  }

  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
  };
}

/**
 * Like getOptionalUser, but asks Supabase Auth whether the session is still
 * valid (getUser) instead of only checking the token locally (getClaims).
 * A token from a session that was logged out is then rejected straight away,
 * not only when it expires. Use it where a request costs money without
 * touching the database, such as the recipe import's AI call.
 */
export async function getVerifiedUser(): Promise<CurrentUser | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    return null;
  }

  return {
    id: data.user.id,
    email: data.user.email ?? null,
  };
}
