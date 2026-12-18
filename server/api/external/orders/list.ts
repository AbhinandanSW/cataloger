import { define_endpoint } from "@/server/api/external/endpoint";
import { list_orders } from "@/server/api/internal/orders/list";
import { list_query } from "@/server/services/orders";

/** GET /api/v1/workspaces/:ws/orders */
export const list_orders_endpoint = define_endpoint({
  method: "GET",
  path: "/workspaces/:ws/orders",
  tag: "Orders",
  access: "read",
  summary: "List orders",
  description: "Newest first. Use `unsynced=1` to fetch only orders not yet copied to your system, and `cursor` to page.",
  query: list_query,
  returns: "A page of orders with counts per status.",
  handler: list_orders,
});
