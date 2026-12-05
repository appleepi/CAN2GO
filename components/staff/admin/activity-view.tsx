/**
 * /staff/activity (admin only, plan §6, §9): the activity log, newest first.
 * A GET form filters by action and Manila days (so the filter is in the URL);
 * 50 rows a page with Previous / Next links. A table on wide screens, cards on
 * phones. The log holds IDs and the change only (D-24); names come from the
 * current profiles, dishes and customers when the page is read.
 */
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ACTION_GROUPS, actionLabel, actorText, describeEntry, type ActivityEntry } from "@/lib/activity/labels";
import { activityHref, ACTIVITY_PAGE_SIZE, pageCount, type ActivityFilter } from "@/lib/activity/params";
import { cx } from "@/lib/cx";
import { rangeLabel } from "@/lib/reports/range";
import { formatDate, formatTime } from "@/lib/time";

const fieldClass = "mt-1.5 block min-h-11 w-full rounded-lg bg-paper px-3 text-base text-ink ring-1 ring-line-strong ring-inset";

type Props = {
  filter: ActivityFilter;
  /** a problem with the dates in the URL */
  problem: string | null;
  entries: ActivityEntry[] | null;
  total: number;
};

export function ActivityView({ filter, problem, entries, total }: Props) {
  const pages = pageCount(total);
  const first = total === 0 ? 0 : (filter.page - 1) * ACTIVITY_PAGE_SIZE + 1;
  const last = Math.min(total, filter.page * ACTIVITY_PAGE_SIZE);

  return (
    <div>
      <form action="/staff/activity" aria-label="Filter the activity log" className="rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line">
        <div className="grid grid-cols-2 items-end gap-3 md:flex md:flex-wrap">
          <div className="col-span-2 min-w-0 md:w-72">
            <label htmlFor="activity-action" className="block text-sm font-semibold">
              Action
            </label>
            <select id="activity-action" name="action" defaultValue={filter.action} className={fieldClass}>
              <option value="">All actions</option>
              {ACTION_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {Object.entries(group.actions).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="min-w-0 md:w-44">
            <label htmlFor="activity-from" className="block text-sm font-semibold">
              From
            </label>
            <input id="activity-from" name="from" type="date" defaultValue={filter.from} required className={fieldClass} />
          </div>
          <div className="min-w-0 md:w-44">
            <label htmlFor="activity-to" className="block text-sm font-semibold">
              To
            </label>
            <input id="activity-to" name="to" type="date" defaultValue={filter.to} required className={fieldClass} />
          </div>
          <button type="submit" className={buttonClass("primary", "md", "col-span-2 md:px-8")}>
            Show
          </button>
        </div>
        <p className="mt-2 text-sm text-muted">Canteen days (Philippine time), both days included.</p>
      </form>

      {problem && (
        <Notice tone="error" className="mt-4">
          {problem}
        </Notice>
      )}

      {entries && (
        <section aria-labelledby="activity-results" className="mt-6">
          <h2 id="activity-results" className="text-lg font-semibold">
            {filter.action ? actionLabel(filter.action) : "All actions"}, {rangeLabel(filter)}
          </h2>
          <p className="text-muted" data-testid="activity-count">
            {total === 0 ? "Nothing was logged in these days." : `Showing ${first}–${last} of ${total}.`}
          </p>
          {entries.length > 0 && <ActivityTable entries={entries} />}
          {pages > 1 && <Pager filter={filter} pages={pages} />}
        </section>
      )}
    </div>
  );
}

function When({ at }: { at: string }) {
  return (
    <time dateTime={at} className="tabular-nums whitespace-nowrap">
      {formatDate(at)}, {formatTime(at)}
    </time>
  );
}

function ActivityTable({ entries }: { entries: ActivityEntry[] }) {
  return (
    <div className="mt-3 overflow-hidden rounded-xl bg-paper shadow-1 ring-1 ring-line">
      <table data-testid="activity-table" className="hidden w-full text-left md:table">
        <thead className="border-b border-line text-sm text-muted">
          <tr>
            <th scope="col" className="px-5 py-3 font-semibold">When</th>
            <th scope="col" className="px-3 py-3 font-semibold">Who</th>
            <th scope="col" className="px-3 py-3 font-semibold">What</th>
            <th scope="col" className="px-5 py-3 font-semibold">Details</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {entries.map((e) => (
            <tr key={e.id} className="align-top">
              <td className="px-5 py-3">
                <When at={e.createdAt} />
              </td>
              <td className={cx("px-3 py-3", !e.actorName && "text-muted")}>{actorText(e)}</td>
              <td className="px-3 py-3 font-semibold">{actionLabel(e.action)}</td>
              <td className="px-5 py-3 break-words">{describeEntry(e) || <span className="text-muted">None</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul data-testid="activity-cards" className="divide-y divide-line md:hidden">
        {entries.map((e) => (
          <li key={e.id} className="px-4 py-3">
            <p className="font-semibold">{actionLabel(e.action)}</p>
            {describeEntry(e) && <p className="break-words">{describeEntry(e)}</p>}
            <p className="text-sm text-muted">
              <When at={e.createdAt} />, {actorText(e)}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Pager({ filter, pages }: { filter: ActivityFilter; pages: number }) {
  const prev = filter.page > 1 ? activityHref({ ...filter, page: filter.page - 1 }) : null;
  const next = filter.page < pages ? activityHref({ ...filter, page: filter.page + 1 }) : null;
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3">
      {prev ? (
        <Link href={prev} className={buttonClass("secondary")} prefetch={false}>
          Previous page
        </Link>
      ) : (
        <span />
      )}
      <span className="text-muted">
        Page {filter.page} of {pages}
      </span>
      {next ? (
        <Link href={next} className={buttonClass("secondary")} prefetch={false}>
          Next page
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
