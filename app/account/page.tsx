import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountView } from "@/components/auth/account-view";
import { CustomerPage } from "@/components/shell/customer-page";
import { updateProfileAction } from "@/lib/actions/auth";
import { loadMyAccount } from "@/lib/data/accounts";
import { loadMyCredit } from "@/lib/data/credit";
import { getViewer } from "@/lib/data/viewer";

export const metadata: Metadata = { title: "My account" };

/** Signed-in users only: everyone else goes to sign in and comes back here. */
export default async function AccountPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/account");
  const [loaded, credit] = await Promise.all([loadMyAccount(viewer.userId), loadMyCredit()]);
  return (
    <CustomerPage>
      <AccountView
        account={loaded.ok ? loaded.data : null}
        action={updateProfileAction}
        unavailable={!loaded.ok}
        credit={credit.ok ? credit.data : null}
      />
    </CustomerPage>
  );
}
