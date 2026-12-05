/** /staff/menu/[id] (admin only, §5.2, §6): edit or hide a dish. Staff get 403. */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DishForm } from "@/components/staff/dish-form";
import { StaffFrame } from "@/components/staff/staff-frame";
import { StaffPageHeader } from "@/components/staff/staff-page-header";
import { Notice } from "@/components/ui/notice";
import { saveDishAction } from "@/lib/actions/menu";
import { loadCategories, loadDish } from "@/lib/data/menu-staff";
import { requireStaff } from "@/lib/data/viewer";

export const metadata: Metadata = { title: "Edit a dish" };

export default async function EditDishPage({ params }: PageProps<"/staff/menu/[id]">) {
  const viewer = await requireStaff("/staff/menu/[id]");
  const { id } = await params;
  const [dish, categories] = await Promise.all([loadDish(id), loadCategories()]);
  if (dish.ok && dish.data === null) notFound();

  return (
    <StaffFrame viewer={viewer} current="menu">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <Link href="/staff/menu" className="mb-2 inline-flex min-h-11 items-center font-semibold text-red-deep underline-offset-4 hover:underline">
          Back to the menu
        </Link>
        <StaffPageHeader
          title={dish.ok && dish.data ? dish.data.name : "Edit a dish"}
          intro="Sold out and servings are set on the menu list. Price changes never touch orders already placed."
        />
        <div className="mt-6">
          {dish.ok && dish.data && categories.ok ? (
            <DishForm dish={dish.data} categories={categories.data} action={saveDishAction} />
          ) : (
            <Notice tone="error">The dish didn&apos;t load. Check your connection, then reload the page.</Notice>
          )}
        </div>
      </div>
    </StaffFrame>
  );
}
