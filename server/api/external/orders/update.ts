import { define_endpoint } from "@/server/api/external/endpoint";
import { update_order } from "@/server/api/internal/orders/update";
import { update_order_body } from "@/types/api";

/** PATCH /api/v1/orders/:id */
export const update_order_endpoint = define_endpoint({
  method: "PATCH",
  path: "/orders/:id",
  tag: "Orders",
  access: "write",
  summary: "Update an order",
  description: "Change the status, or record the order's id in your system and mark it synced.",
  body: update_order_body,
  returns: "The updated order.",
  handler: update_order,
});
