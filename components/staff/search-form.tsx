/** A GET search box for staff lists (?q=), so results can be bookmarked and work without JavaScript. */
import { Search } from "lucide-react";
import { buttonClass } from "@/components/ui/button";

type Props = { action: string; query: string; label: string; placeholder?: string };

export function SearchForm({ action, query, label, placeholder }: Props) {
  return (
    <form action={action} role="search" className="flex w-full gap-2 sm:max-w-md">
      <label htmlFor="q" className="sr-only">
        {label}
      </label>
      <div className="relative min-w-0 flex-1">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted" />
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={query}
          maxLength={100}
          placeholder={placeholder}
          className="block min-h-11 w-full rounded-lg bg-paper pr-3 pl-10 text-base text-ink ring-1 ring-line-strong ring-inset placeholder:text-muted"
        />
      </div>
      <button type="submit" className={buttonClass("secondary")}>
        Search
      </button>
    </form>
  );
}
