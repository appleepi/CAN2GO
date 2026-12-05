/**
 * The home page is today's menu (§5.2, §6; FR-01, US-01): the canteen status
 * line, the customer's orders in progress (pinned tickets), today's
 * specials, category chips, search and the list. Server-rendered with the
 * public client; fails soft with "The menu didn't load" when there is no backend.
 */
import { MenuBoard } from "@/components/menu/menu-board";
import { MenuHero } from "@/components/menu/menu-hero";
import { MenuLoadError } from "@/components/menu/menu-load-error";
import { CartBarLive } from "@/components/order/cart-bar-live";
import { PinnedOrders } from "@/components/order/pinned-orders";
import { BackendNote } from "@/components/shell/backend-note";
import { CustomerPage } from "@/components/shell/customer-page";
import { StatusLine } from "@/components/shell/status-line";
import { loadMenu } from "@/lib/data/menu";
import { loadMyActiveOrders } from "@/lib/data/orders";
import { getViewer } from "@/lib/data/viewer";
import { statusLineFor } from "@/lib/menu/status";
import { categorySlug, menuSearch } from "@/lib/validation/menu";

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const search = menuSearch(params.q);
  const category = categorySlug(params.category);
  const [menu, viewer] = await Promise.all([loadMenu({ search, category }), getViewer()]);
  const active = viewer ? await loadMyActiveOrders() : null;

  return (
    <CustomerPage
      statusLine={menu.ok ? <StatusLine status={statusLineFor(menu.data.status)} /> : null}
      bottomBar={<CartBarLive />}
      hero={<MenuHero>{active?.ok && <PinnedOrders orders={active.data} />}</MenuHero>}
    >
      <div className="mx-auto max-w-3xl px-4 pb-12">
        {menu.ok ? (
          <MenuBoard
            categories={menu.data.categories}
            dishes={menu.data.dishes}
            limits={menu.data.info.limits}
            search={search}
            category={category}
          />
        ) : (
          <div className="pt-6">
            <MenuLoadError />
            {menu.reason === "not_configured" && <BackendNote />}
          </div>
        )}
      </div>
    </CustomerPage>
  );
}
