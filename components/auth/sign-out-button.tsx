/** "Sign out" in the account menus. A form, so signing out is a POST (a Server Action), never a link. */
import { LogOut } from "lucide-react";
import { signOutAction } from "@/lib/actions/auth";

export function SignOutButton() {
  return (
    <form action={signOutAction}>
      <button type="submit" className="flex min-h-11 w-full items-center gap-2 px-4 font-medium hover:bg-canvas">
        <LogOut aria-hidden className="size-5 text-muted" />
        Sign out
      </button>
    </form>
  );
}
