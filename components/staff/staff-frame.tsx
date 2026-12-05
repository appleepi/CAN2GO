/** The staff shell filled in from the signed-in staff member (lib/data/viewer.ts). */
import type { ReactNode } from "react";
import { StaffShell, type StaffSection } from "@/components/shell/staff-shell";
import type { StaffViewer } from "@/lib/data/viewer";

export function StaffFrame({ viewer, current, children }: { viewer: StaffViewer; current: StaffSection; children: ReactNode }) {
  return (
    <StaffShell role={viewer.role} userName={viewer.fullName || viewer.email || "Staff"} current={current}>
      {children}
    </StaffShell>
  );
}
