/**
 * /staff/data (admin only, plan §3, §6): Clear demo data. Staff get 403
 * (proxy + requireStaff); the action and clear_demo_data() check the admin
 * role again (D-88).
 */
import type { Metadata } from "next";
import { DemoDataView } from "@/components/staff/admin/demo-data-view";
import { BackendNote } from "@/components/shell/backend-note";
import { StaffFrame } from "@/components/staff/staff-frame";
import { StaffPageHeader } from "@/components/staff/staff-page-header";
import { Notice } from "@/components/ui/notice";
import { clearDemoDataAction } from "@/lib/actions/admin";
import { loadDemoCounts } from "@/lib/data/admin";
import { requireStaff } from "@/lib/data/viewer";

export const metadata: Metadata = { title: "Demo data" };

export default async function DemoDataPage() {
  const viewer = await requireStaff("/staff/data");
  const counts = await loadDemoCounts();

  return (
    <StaffFrame viewer={viewer} current="data">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <StaffPageHeader
          title="Demo data"
          intro="The practice dishes, customers and orders from the seed. Clear them before the canteen goes live."
        />
        <div className="mt-6">
          {!counts.ok && (
            <>
              <Notice tone="error" className="mb-6">
                The demo data counts didn&apos;t load. Check your connection, then reload the page.
              </Notice>
              {counts.reason === "not_configured" && <BackendNote />}
            </>
          )}
          <DemoDataView counts={counts.ok ? counts.data : null} action={clearDemoDataAction} />
        </div>
      </div>
    </StaffFrame>
  );
}
