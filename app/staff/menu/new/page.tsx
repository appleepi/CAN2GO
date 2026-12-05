/** /staff/menu/new (admin only, §5.2, §6): add a dish. Staff get 403. */
import type { Metadata } from "next";
import Link from "next/link";
import { DishForm } from "@/components/staff/dish-form";
import { StaffFrame } from "@/components/staff/staff-frame";
import { StaffPageHeader } from "@/components/staff/staff-page-header";
import { Notice } from "@/components/ui/notice";
import { saveDishAction } from "@/lib/actions/menu";
import { loadCategories } from "@/lib/data/menu-staff";
import { requireStaff } from "@/lib/data/viewer";

export const metadata: Metadata = { title: "Add a dish" };

export default async function NewDishPage() {
  const viewer = await requireStaff("/staff/menu/new");
  const categories = await loadCategories();

  return (
    <StaffFrame viewer={viewer} current="menu">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <BackToMenu />
        <StaffPageHeader title="Add a dish" intro="A new dish starts on sale, with servings not counted." />
        <div className="mt-6">
          {categories.ok ? (
            <DishForm dish={null} categories={categories.data} action={saveDishAction} />
          ) : (
            <Notice tone="error">The categories didn&apos;t load. Check your connection, then reload the page.</Notice>
          )}
        </div>
      </div>
    </StaffFrame>
  );
}

function BackToMenu() {
  return (
    <Link href="/staff/menu" className="mb-2 inline-flex min-h-11 items-center font-semibold text-red-deep underline-offset-4 hover:underline">
      Back to the menu
    </Link>
  );
}
