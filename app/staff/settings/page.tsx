/** /staff/settings (admin only, §5.9, §6): hours, pausing online ordering and limits. Staff get 403. */
import type { Metadata } from "next";
import { SettingsForms } from "@/components/staff/settings-form";
import { StaffFrame } from "@/components/staff/staff-frame";
import { StaffPageHeader } from "@/components/staff/staff-page-header";
import { Notice } from "@/components/ui/notice";
import { saveSettingsAction, setOrderingPausedAction } from "@/lib/actions/menu";
import { loadSettings } from "@/lib/data/menu-staff";
import { requireStaff } from "@/lib/data/viewer";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const viewer = await requireStaff("/staff/settings");
  const settings = await loadSettings();

  return (
    <StaffFrame viewer={viewer} current="settings">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <StaffPageHeader title="Settings" intro="The DEMO values come from the plan. Confirm each one with the canteen before going live." />
        <div className="mt-6">
          {settings.ok ? (
            <SettingsForms settings={settings.data} saveAction={saveSettingsAction} pauseAction={setOrderingPausedAction} />
          ) : (
            <Notice tone="error">The settings didn&apos;t load. Check your connection, then reload the page.</Notice>
          )}
        </div>
      </div>
    </StaffFrame>
  );
}
