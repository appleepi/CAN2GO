/** /staff/menu/categories (admin only, §5.2, §6): the menu's categories. Staff get 403. */
import type { Metadata } from "next";
import Link from "next/link";
import { CategoriesEditor } from "@/components/staff/categories-editor";
import { StaffFrame } from "@/components/staff/staff-frame";
import { StaffPageHeader } from "@/components/staff/staff-page-header";
import { Notice } from "@/components/ui/notice";
import { saveCategoryAction } from "@/lib/actions/menu";
import { loadCategories } from "@/lib/data/menu-staff";
import { requireStaff } from "@/lib/data/viewer";

export const metadata: Metadata = { title: "Categories" };

export default async function CategoriesPage() {
  const viewer = await requireStaff("/staff/menu/categories");
  const categories = await loadCategories();

  return (
    <StaffFrame viewer={viewer} current="menu">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <Link href="/staff/menu" className="mb-2 inline-flex min-h-11 items-center font-semibold text-red-deep underline-offset-4 hover:underline">
          Back to the menu
        </Link>
        <StaffPageHeader
          title="Categories"
          intro="The chips on the menu, in this order. Hiding a category hides its dishes too; categories are never deleted."
        />
        <div className="mt-6">
          {categories.ok ? (
            <CategoriesEditor categories={categories.data} action={saveCategoryAction} />
          ) : (
            <Notice tone="error">The categories didn&apos;t load. Check your connection, then reload the page.</Notice>
          )}
        </div>
      </div>
    </StaffFrame>
  );
}
