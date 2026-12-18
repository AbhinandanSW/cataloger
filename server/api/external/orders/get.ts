import { define_endpoint } from "@/server/api/external/endpoint";
import { get_order } from "@/server/api/internal/orders/get";

/** GET /api/v1/orders/:id */
export const get_order_endpoint = define_endpoint({
  method: "GET",
  path: "/orders/:id",
  tag: "Orders",
  access: "read",
  summary: "Get an order",
  description: "One order with its items.",
  returns: "The order.",
  handler: get_order,
});
