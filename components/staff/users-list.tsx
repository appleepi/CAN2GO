"use client";
/**
 * /staff/users (admin only, §3): every account with its role and status.
 * The admin changes a role or deactivates / reactivates an account; the
 * database refuses to demote or deactivate the last active admin, and the
 * list disables those controls for it too.
 */
import { CircleCheck, CircleOff } from "lucide-react";
import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";
import type { AppRole } from "@/lib/auth/access";
import { isLastActiveAdmin } from "@/lib/auth/last-admin";
import { cx } from "@/lib/cx";
import type { UserRow } from "@/lib/data/types";
import { IDLE, type FormAction } from "@/lib/forms";
import { ROLE_LABEL } from "@/lib/labels";

type Props = {
  users: UserRow[];
  /** the signed-in admin */
  currentUserId: string;
  setRoleAction: FormAction;
  setActiveAction: FormAction;
};

const ROLES: AppRole[] = ["customer", "staff", "admin"];

export function UsersList({ users, currentUserId, setRoleAction, setActiveAction }: Props) {
  if (users.length === 0) {
    return <p className="rounded-xl bg-paper px-5 py-8 text-center text-muted shadow-1 ring-1 ring-line">No accounts match that search.</p>;
  }
  return (
    <div className="overflow-hidden rounded-xl bg-paper shadow-1 ring-1 ring-line">
      <div aria-hidden className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.6fr)_auto] gap-4 border-b border-line px-5 py-3 text-sm font-semibold text-muted lg:grid">
        <span>Name and email</span>
        <span>Status</span>
        <span>Role</span>
        <span className="w-32 text-right">Account</span>
      </div>
      <ul data-testid="users-list" className="divide-y divide-line">
        {users.map((user) => (
          <UserItem
            key={user.id}
            user={user}
            isMe={user.id === currentUserId}
            lastAdmin={isLastActiveAdmin(users, user.id)}
            setRoleAction={setRoleAction}
            setActiveAction={setActiveAction}
          />
        ))}
      </ul>
    </div>
  );
}

type ItemProps = {
  user: UserRow;
  isMe: boolean;
  lastAdmin: boolean;
  setRoleAction: FormAction;
  setActiveAction: FormAction;
};

function UserItem({ user, isMe, lastAdmin, setRoleAction, setActiveAction }: ItemProps) {
  const [roleState, roleFormAction] = useActionState(setRoleAction, IDLE);
  const [activeState, activeFormAction] = useActionState(setActiveAction, IDLE);
  const [role, setRole] = useState<AppRole>(user.role);
  const message = activeState.status !== "idle" ? activeState : roleState;
  const roleSelectId = `role-${user.id}`;

  return (
    <li data-testid="user-row" data-role={user.role} className="px-5 py-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.6fr)_auto] lg:items-center lg:gap-4">
        <div className="min-w-0">
          <p className="font-semibold">
            {user.fullName}
            {isMe && <span className="font-normal text-muted"> (you)</span>}
          </p>
          <p className="truncate text-muted">{user.email}</p>
        </div>

        <p className={cx("flex items-center gap-1.5 font-semibold", user.isActive ? "text-leaf" : "text-chili")}>
          {user.isActive ? <CircleCheck aria-hidden className="size-4" /> : <CircleOff aria-hidden className="size-4" />}
          {user.isActive ? "Active" : "Deactivated"}
        </p>

        <form action={roleFormAction} className="flex items-end gap-2">
          <input type="hidden" name="userId" value={user.id} />
          <div className="min-w-0 flex-1">
            <label htmlFor={roleSelectId} className="text-sm font-semibold lg:sr-only">
              Role
            </label>
            <select
              id={roleSelectId}
              name="role"
              value={role}
              onChange={(e) => setRole(e.target.value as AppRole)}
              disabled={lastAdmin}
              className="mt-1 block min-h-11 w-full rounded-lg bg-paper px-3 text-base text-ink ring-1 ring-line-strong ring-inset disabled:bg-canvas disabled:text-muted lg:mt-0"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </div>
          {/* shown once another role is picked */}
          {role !== user.role && !lastAdmin && (
            <SubmitButton variant="primary" pendingLabel="Saving…">
              Change role
            </SubmitButton>
          )}
        </form>

        <form action={activeFormAction} className="lg:w-32 lg:text-right">
          <input type="hidden" name="userId" value={user.id} />
          <input type="hidden" name="active" value={user.isActive ? "false" : "true"} />
          <SubmitButton
            variant={user.isActive ? "danger-secondary" : "secondary"}
            pendingLabel="Saving…"
            disabled={lastAdmin && user.isActive}
            className="w-full"
          >
            {user.isActive ? "Deactivate" : "Reactivate"}
          </SubmitButton>
        </form>
      </div>

      {lastAdmin && (
        <p className="mt-2 text-sm text-muted">The last active admin can&apos;t be demoted or deactivated. Make another account an admin first.</p>
      )}
      {message.status !== "idle" && message.message && (
        <Notice tone={message.status === "success" ? "success" : "error"} className="mt-3">
          {message.message}
        </Notice>
      )}
    </li>
  );
}
