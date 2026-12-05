/** /staff/reports: the first report (Sales by day, this week). Staff and admin. */
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/data/viewer";

export default async function ReportsPage() {
  await requireStaff("/staff/reports");
  redirect("/staff/reports/sales");
}
