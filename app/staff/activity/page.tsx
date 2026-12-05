/**
 * /staff/activity (admin only, plan §6, §9): the activity log, filtered by
 * action and Manila days, 50 a page. Staff get 403 (proxy + requireStaff), and
 * admin_activity_log() checks is_admin() again.
 */
import type { Metadata } from "next";
import { ActivityView } from "@/components/staff/admin/activity-view";
import { BackendNote } from "@/components/shell/backend-note";
import { StaffFrame } from "@/components/staff/staff-frame";
import { StaffPageHeader } from "@/components/staff/staff-page-header";
import { Notice } from "@/components/ui/notice";
import { parseActivityParams } from "@/lib/activity/params";
import { loadActivity } from "@/lib/data/admin";
import { loadCanteenStatus } from "@/lib/data/menu";
import { requireStaff } from "@/lib/data/viewer";
import { RANGE_PROBLEM_TEXT } from "@/lib/reports/range";
import { manilaDay } from "@/lib/time";

export const metadata: Metadata = { title: "Activity log" };

export default async function ActivityPage({ searchParams }: PageProps<"/staff/activity">) {
  const viewer = await requireStaff("/staff/activity");
  const [status, query] = await Promise.all([loadCanteenStatus(), searchParams]);
  const today = manilaDay(status?.now ?? new Date().toISOString());
  const { filter, problem } = parseActivityParams(query, today);
  const loaded = problem ? null : await loadActivity(filter);

  return (
    <StaffFrame viewer={viewer} current="activity">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <StaffPageHeader
          title="Activity log"
          intro="Who did what and when: orders, payments and voids, menu and settings changes, roles, and every report run. Entries can't be changed or deleted."
        />
        <div className="mt-6">
          <ActivityView
            filter={filter}
            problem={problem ? RANGE_PROBLEM_TEXT[problem] : null}
            entries={loaded?.ok ? loaded.data.entries : null}
            total={loaded?.ok ? loaded.data.total : 0}
          />
          {loaded && !loaded.ok && (
            <>
              <Notice tone="error" className="mt-6">
                The activity log didn&apos;t load. Check your connection, then reload the page.
              </Notice>
              {loaded.reason === "not_configured" && <BackendNote />}
            </>
          )}
        </div>
      </div>
    </StaffFrame>
  );
}
