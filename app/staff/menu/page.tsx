/** /staff/menu (staff and admin, §5.2): mark dishes sold out and set servings. Admins also add and edit dishes. */
import type { Metadata } from "next";
import { MenuPanel } from "@/components/staff/menu-panel";
import { StaffFrame } from "@/components/staff/staff-frame";
import { StaffPageHeader } from "@/components/staff/staff-page-header";
import { Notice } from "@/components/ui/notice";
import { setAvailabilityAction } from "@/lib/actions/menu";
import { loadStaffMenu } from "@/lib/data/menu-staff";
import { requireStaff } from "@/lib/data/viewer";
import { categorySlug } from "@/lib/validation/menu";

export const metadata: Metadata = { title: "Menu" };

const MENU_PANEL_INTRO = "Switch a dish to sold out, or set how many servings are left today. Open menus update within 30 seconds.";

export default async function StaffMenuPage({ searchParams }: PageProps<"/staff/menu">) {
  const viewer = await requireStaff("/staff/menu");
  const category = categorySlug((await searchParams).category);
  const loaded = await loadStaffMenu(category || null);

  return (
    <StaffFrame viewer={viewer} current="menu">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <StaffPageHeader title="Menu" intro={MENU_PANEL_INTRO} />
        <div className="mt-6">
          {loaded.ok ? (
            <MenuPanel
              dishes={loaded.data.dishes}
              categories={loaded.data.categories}
              category={category}
              isAdmin={viewer.role === "admin"}
              setAvailabilityAction={setAvailabilityAction}
            />
          ) : (
            <Notice tone="error">The menu didn&apos;t load. Check your connection, then reload the page.</Notice>
          )}
        </div>
      </div>
    </StaffFrame>
  );
}
