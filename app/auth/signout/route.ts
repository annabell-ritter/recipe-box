import { createClient } from "@/lib/supabase/server";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Where pages send a visitor whose session Supabase Auth no longer accepts
 * (for example after logging out on another device), instead of straight to
 * the login page.
 *
 * The proxy only checks the token in the cookie (getClaims), which stays valid
 * until it expires even after its session has ended. The pages ask Supabase
 * Auth (getUser). Without this route the page would send the visitor to login,
 * the proxy would see the still-valid token and send them back, and the two
 * would redirect each other in a loop. Clearing the session cookies here makes
 * both agree that nobody is signed in.
 *
 * A session that is still valid is left alone, so a link to this route
 * cannot log anyone out.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (!error && data.user) {
    return NextResponse.redirect(new URL("/recipes", request.url));
  }

  // "local" only clears this browser's cookies; the session is already gone
  // on the server.
  await supabase.auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL("/auth/login", request.url));
}
