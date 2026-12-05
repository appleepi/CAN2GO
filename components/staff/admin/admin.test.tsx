/**
 * Component tests for the Phase 7 admin tools and the staff navigation
 * (plan §6, §11; NFR-04), rendered to HTML with react-dom/server.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StaffShell } from "@/components/shell/staff-shell";
import { ActivityView } from "@/components/staff/admin/activity-view";
import { DemoDataView } from "@/components/staff/admin/demo-data-view";
import { FIXTURE_ACTIVITY, FIXTURE_ACTIVITY_FILTER, FIXTURE_DEMO_COUNTS, FIXTURE_DEMO_COUNTS_EMPTY } from "@/lib/fixtures/admin";
import { IDLE } from "@/lib/forms";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/staff" }));
vi.mock("@/lib/actions/auth", () => ({ signOutAction: async () => undefined }));

const noop = async () => IDLE;

function links(html: string): string[] {
  return [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]);
}

describe("staff navigation (D-92)", () => {
  it("staff: six links in the bar, no More menu on wide screens, no admin pages", () => {
    const html = renderToStaticMarkup(
      <StaffShell role="staff" userName="Kent Cruz" current="home">
        <p>x</p>
      </StaffShell>,
    );
    expect(html).not.toContain("/staff/activity");
    expect(html).not.toContain("/staff/data");
    expect(html).not.toContain("/staff/users");
    // the phone bar has 4 + More (6 items); the wide bar has no More
    expect(html.match(/More staff pages/g)).toHaveLength(1);
  });

  it("admin: Users and Settings in the bar from 1280 px, Activity log and Demo data only behind More", () => {
    const html = renderToStaticMarkup(
      <StaffShell role="admin" userName="Demo Owner" current="activity">
        <p>x</p>
      </StaffShell>,
    );
    // Activity log: only in the three More menus (phone, tablet, wide); Users: the bar, the tablet More and the phone More
    expect(links(html).filter((h) => h === "/staff/activity")).toHaveLength(3);
    expect(links(html).filter((h) => h === "/staff/users")).toHaveLength(3);
    expect(html).toContain('class="hidden xl:block"');
    // phone More + tablet More + wide More
    expect(html.match(/More staff pages/g)).toHaveLength(3);
    expect(html).toContain("Skip to content");
  });
});

describe("ActivityView", () => {
  it("shows labels, details, who, the count and a pager", () => {
    const html = renderToStaticMarkup(<ActivityView filter={FIXTURE_ACTIVITY_FILTER} problem={null} entries={FIXTURE_ACTIVITY} total={212} />);
    expect(html).toContain("Report run");
    expect(html).toContain("Sales by day, Mon, 23 Nov 2026 to Sun, 29 Nov 2026");
    expect(html).toContain("System (seed or SQL editor)");
    expect(html).toContain("Showing 1–50 of 212.");
    expect(html).toContain("Page 1 of 5");
    expect(html).toContain('href="/staff/activity?from=2026-11-24&amp;to=2026-11-30&amp;page=2"');
  });

  it("says when nothing was logged, and shows a range problem instead of results", () => {
    expect(renderToStaticMarkup(<ActivityView filter={FIXTURE_ACTIVITY_FILTER} problem={null} entries={[]} total={0} />)).toContain(
      "Nothing was logged in these days.",
    );
    const html = renderToStaticMarkup(<ActivityView filter={FIXTURE_ACTIVITY_FILTER} problem="Pick the dates again." entries={null} total={0} />);
    expect(html).toContain("Pick the dates again.");
    expect(html).not.toContain("Showing");
  });
});

describe("DemoDataView", () => {
  it("lists the demo rows and keeps Clear demo data off until CLEAR is typed", () => {
    const html = renderToStaticMarkup(<DemoDataView counts={FIXTURE_DEMO_COUNTS} action={noop} />);
    expect(html).toContain("Dishes");
    expect(html).toContain("Ledger entries");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Clear demo data<\/button>/);
    expect(html).toContain("Type CLEAR to confirm");
    // D-102: staff-recorded entries on demo orders or for demo customers go too
    expect(html).toContain("Ledger entries recorded on a demo order or for a demo customer are deleted too, even if a staff member recorded them");
  });

  it("says when there is nothing to clear", () => {
    expect(renderToStaticMarkup(<DemoDataView counts={FIXTURE_DEMO_COUNTS_EMPTY} action={noop} />)).toContain("There is no demo data.");
  });
});
