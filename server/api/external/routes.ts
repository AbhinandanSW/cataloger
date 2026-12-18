import { to_route, type Endpoint } from "./endpoint";
import { get_workspace_endpoint } from "./workspaces/get";
import { list_publications_endpoint } from "./publications/list";
import { get_publication_endpoint } from "./publications/get";
import { get_publication_progress_endpoint } from "./publications/progress";
import { change_publication_status_endpoint } from "./publications/change_status";
import { publish_publication_endpoint } from "./publications/publish";
import { list_publication_versions_endpoint } from "./publications/versions";
import { list_pages_endpoint } from "./pages/list";
import { create_catalog_endpoint } from "./catalogs/create";
import { rebuild_catalog_endpoint } from "./catalogs/rebuild";
import { search_products_endpoint } from "./products/search";
import { get_product_facets_endpoint } from "./products/facets";
import { get_product_endpoint } from "./products/get";
import { list_feeds_endpoint } from "./feeds/list";
import { get_feed_endpoint } from "./feeds/get";
import { sync_feed_endpoint } from "./feeds/sync";
import { list_feed_runs_endpoint } from "./feeds/runs";
import { get_publication_analytics_endpoint } from "./analytics/publication";
import { get_publication_report_endpoint } from "./analytics/report";
import { get_workspace_analytics_endpoint } from "./analytics/workspace";
import { list_orders_endpoint } from "./orders/list";
import { get_order_endpoint } from "./orders/get";
import { update_order_endpoint } from "./orders/update";

/**
 * The external API, served under /api/v1 (app/api/v1/[...path]/route.ts) for clients'
 * platforms. Every call needs an API key: `Authorization: Bearer fbk_…`.
 * Each endpoint documents itself; the list below is also the order of the docs.
 */
export const external_endpoints: Endpoint[] = [
  // Workspaces
  get_workspace_endpoint,

  // Publications
  list_publications_endpoint,
  get_publication_endpoint,
  get_publication_progress_endpoint,
  change_publication_status_endpoint,
  publish_publication_endpoint,
  list_publication_versions_endpoint,

  // Pages
  list_pages_endpoint,

  // Catalogs
  create_catalog_endpoint,
  rebuild_catalog_endpoint,

  // Products
  search_products_endpoint,
  get_product_facets_endpoint,
  get_product_endpoint,

  // Feeds
  list_feeds_endpoint,
  get_feed_endpoint,
  sync_feed_endpoint,
  list_feed_runs_endpoint,

  // Analytics
  get_publication_analytics_endpoint,
  get_publication_report_endpoint,
  get_workspace_analytics_endpoint,

  // Orders
  list_orders_endpoint,
  get_order_endpoint,
  update_order_endpoint,
];

export const external_routes = external_endpoints.map(to_route);
