"use client";

import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";

export function LogoutButton() {
  const router = useRouter();

  const logout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/auth/login");
    router.refresh();
  };

  return (
    // On phones only the icon shows (the header is too narrow for every label);
    // the label stays for screen readers.
    <Button variant="ghost" size="sm" onClick={logout} className="px-2 sm:px-3">
      <LogOut aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">Logout</span>
    </Button>
  );
}
