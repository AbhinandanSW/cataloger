import type { Route } from "@/server/http/router";
import { change_password } from "./account/change_password";
import { get_account } from "./account/get";
import { disable_two_step } from "./account/two_step_disable";
import { enable_two_step } from "./account/two_step_enable";
import { set_up_two_step } from "./account/two_step_setup";
import { get_two_step_status } from "./account/two_step_status";
import { update_account } from "./account/update";
import { get_publication_analytics } from "./analytics/publication";
import { get_publication_report } from "./analytics/report";
import { get_workspace_analytics } from "./analytics/workspace";
import { create_api_key } from "./api_keys/create";
import { list_api_keys } from "./api_keys/list";
import { revoke_api_key } from "./api_keys/revoke";
import { create_asset } from "./assets/create";
import { delete_asset } from "./assets/delete";
import { list_assets } from "./assets/list";
import { update_asset } from "./assets/update";
import { forgot_password } from "./auth/forgot_password";
import { log_in } from "./auth/log_in";
import { log_in_two_step } from "./auth/log_in_two_step";
import { log_out } from "./auth/log_out";
import { reset_password } from "./auth/reset_password";
import { sign_up } from "./auth/sign_up";
import { create_catalog } from "./catalogs/create";
import { preview_catalog } from "./catalogs/preview";
import { rebuild_catalog } from "./catalogs/rebuild";
import { place_order } from "./checkout/place_order";
import { request_checkout_code } from "./checkout/request_code";
import { verify_checkout_code } from "./checkout/verify_code";
import { create_feed } from "./feeds/create";
import { delete_feed } from "./feeds/delete";
import { get_feed } from "./feeds/get";
import { list_feeds } from "./feeds/list";
import { preview_feed } from "./feeds/preview";
import { list_feed_runs } from "./feeds/runs";
import { sync_feed } from "./feeds/sync";
import { update_feed } from "./feeds/update";
import { serve_file } from "./files/serve";
import { create_folder } from "./folders/create";
import { delete_folder } from "./folders/delete";
import { get_folder_tree } from "./folders/tree";
import { update_folder } from "./folders/update";
import { get_jobs_status } from "./admin/jobs";
import { check_health } from "./health/check";
import { invite_member } from "./members/invite";
import { list_members } from "./members/list";
import { remove_member } from "./members/remove";
import { update_member_role } from "./members/update_role";
import { get_order } from "./orders/get";
import { list_orders } from "./orders/list";
import { update_order } from "./orders/update";
import { detect_hotspots } from "./pages/detect_hotspots";
import { import_overlays } from "./pages/import_overlays";
import { get_job } from "./pages/job";
import { list_pages } from "./pages/list";
import { get_outline } from "./pages/outline";
import { reorder_pages } from "./pages/reorder";
import { save_page_overlays } from "./pages/save_overlays";
import { get_plan } from "./plan/get";
import { update_plan } from "./plan/update";
import { get_product_facets } from "./products/facets";
import { get_product } from "./products/get";
import { search_products } from "./products/search";
import { change_publication_status } from "./publications/change_status";
import { create_publication } from "./publications/create";
import { delete_publication } from "./publications/delete";
import { duplicate_publication } from "./publications/duplicate";
import { get_publication } from "./publications/get";
import { insert_pages } from "./publications/insert_pages";
import { list_publications } from "./publications/list";
import { get_publication_progress } from "./publications/progress";
import { publish_publication } from "./publications/publish";
import { replace_publication_pdf } from "./publications/replace_pdf";
import { restore_publication_version } from "./publications/restore_version";
import { update_publication } from "./publications/update";
import { list_publication_versions } from "./publications/versions";
import { presign_upload } from "./uploads/presign";
import { receive_upload } from "./uploads/receive";
import {
  abort_multipart_upload,
  complete_multipart_upload,
  list_upload_parts,
  receive_upload_part,
  start_multipart_upload,
} from "./uploads/multipart";
import { list_archive } from "./viewer/archive";
import { track_events } from "./viewer/events";
import { get_manifest } from "./viewer/manifest";
import { get_pages } from "./viewer/pages";
import { resolve_products } from "./viewer/resolve_products";
import { search_catalog } from "./viewer/search";
import { unlock_catalog } from "./viewer/unlock";
import { create_workspace } from "./workspaces/create";
import { get_workspace } from "./workspaces/get";
import { list_workspaces } from "./workspaces/list";
import { update_workspace } from "./workspaces/update";

/**
 * The internal API, served under /api/internal (app/api/internal/[...path]/route.ts).
 * Used only by our own pages and the public reader; callers are identified by the session
 * cookie. Clients' platforms use the external API instead (server/api/external).
 */
export const internal_routes: Route[] = [  // Health
  { method: "GET", path: "/health", auth: "public", handler: check_health },
  { method: "GET", path: "/admin/jobs", auth: "user", handler: get_jobs_status },

  // Auth
  { method: "POST", path: "/auth/signup", auth: "public", handler: sign_up },
  { method: "POST", path: "/auth/login", auth: "public", handler: log_in },
  { method: "POST", path: "/auth/login/two-step", auth: "public", handler: log_in_two_step },
  { method: "GET", path: "/me/two-step", auth: "user", handler: get_two_step_status },
  { method: "POST", path: "/me/two-step/setup", auth: "user", handler: set_up_two_step },
  { method: "POST", path: "/me/two-step/enable", auth: "user", handler: enable_two_step },
  { method: "POST", path: "/me/two-step/disable", auth: "user", handler: disable_two_step },
  { method: "POST", path: "/auth/logout", auth: "optional", handler: log_out },
  { method: "POST", path: "/auth/forgot", auth: "public", handler: forgot_password },
  { method: "POST", path: "/auth/reset", auth: "public", handler: reset_password },
  { method: "GET", path: "/me", auth: "user", handler: get_account },
  { method: "PATCH", path: "/me", auth: "user", handler: update_account },
  { method: "POST", path: "/me/password", auth: "user", handler: change_password },

  // Workspaces & members
  { method: "GET", path: "/workspaces", auth: "user", handler: list_workspaces },
  { method: "POST", path: "/workspaces", auth: "user", handler: create_workspace },
  { method: "GET", path: "/workspaces/:ws", auth: "user", handler: get_workspace },
  { method: "PATCH", path: "/workspaces/:ws", auth: "user", handler: update_workspace },
  { method: "GET", path: "/workspaces/:ws/plan", auth: "user", handler: get_plan },
  { method: "PUT", path: "/workspaces/:ws/plan", auth: "user", handler: update_plan },
  { method: "GET", path: "/workspaces/:ws/api-keys", auth: "user", handler: list_api_keys },
  { method: "POST", path: "/workspaces/:ws/api-keys", auth: "user", handler: create_api_key },
  { method: "DELETE", path: "/api-keys/:id", auth: "user", handler: revoke_api_key },
  { method: "GET", path: "/workspaces/:ws/members", auth: "user", handler: list_members },
  { method: "POST", path: "/workspaces/:ws/members", auth: "user", handler: invite_member },
  { method: "PATCH", path: "/workspaces/:ws/members/:userId", auth: "user", handler: update_member_role },
  { method: "DELETE", path: "/workspaces/:ws/members/:userId", auth: "user", handler: remove_member },

  // Folders
  { method: "GET", path: "/workspaces/:ws/folders", auth: "user", handler: get_folder_tree },
  { method: "POST", path: "/workspaces/:ws/folders", auth: "user", handler: create_folder },
  { method: "PATCH", path: "/folders/:id", auth: "user", handler: update_folder },
  { method: "DELETE", path: "/folders/:id", auth: "user", handler: delete_folder },

  // Uploads (local stand-in for signed S3 URLs)
  { method: "POST", path: "/uploads/presign", auth: "user", handler: presign_upload },
  { method: "PUT", path: "/uploads/:key", auth: "user", handler: receive_upload },
  { method: "POST", path: "/uploads/multipart", auth: "user", handler: start_multipart_upload },
  { method: "GET", path: "/uploads/:key/parts", auth: "user", handler: list_upload_parts },
  { method: "PUT", path: "/uploads/:key/parts/:n", auth: "user", handler: receive_upload_part },
  { method: "POST", path: "/uploads/:key/complete", auth: "user", handler: complete_multipart_upload },
  { method: "DELETE", path: "/uploads/:key", auth: "user", handler: abort_multipart_upload },

  // Publications
  { method: "GET", path: "/workspaces/:ws/publications", auth: "user", handler: list_publications },
  { method: "POST", path: "/workspaces/:ws/publications", auth: "user", handler: create_publication },
  { method: "POST", path: "/workspaces/:ws/catalogs", auth: "user", handler: create_catalog },
  { method: "POST", path: "/workspaces/:ws/catalogs/preview", auth: "user", handler: preview_catalog },
  { method: "POST", path: "/publications/:id/rebuild", auth: "user", handler: rebuild_catalog },
  { method: "GET", path: "/publications/:id", auth: "user", handler: get_publication },
  { method: "PATCH", path: "/publications/:id", auth: "user", handler: update_publication },
  { method: "DELETE", path: "/publications/:id", auth: "user", handler: delete_publication },
  { method: "GET", path: "/publications/:id/progress", auth: "user", handler: get_publication_progress },
  { method: "POST", path: "/publications/:id/status", auth: "user", handler: change_publication_status },
  { method: "POST", path: "/publications/:id/publish", auth: "user", handler: publish_publication },
  { method: "GET", path: "/publications/:id/versions", auth: "user", handler: list_publication_versions },
  { method: "POST", path: "/publications/:id/versions/:version/restore", auth: "user", handler: restore_publication_version },
  { method: "POST", path: "/publications/:id/replace-pdf", auth: "user", handler: replace_publication_pdf },
  { method: "POST", path: "/publications/:id/duplicate", auth: "user", handler: duplicate_publication },

  // Pages & hotspots (editor)
  { method: "GET", path: "/publications/:id/pages", auth: "user", handler: list_pages },
  { method: "PUT", path: "/publications/:id/pages/:n/overlays", auth: "user", handler: save_page_overlays },
  { method: "POST", path: "/publications/:id/pages/reorder", auth: "user", handler: reorder_pages },
  { method: "GET", path: "/publications/:id/outline", auth: "user", handler: get_outline },
  { method: "POST", path: "/publications/:id/pages/insert", auth: "user", handler: insert_pages },
  { method: "POST", path: "/publications/:id/overlays/import", auth: "user", handler: import_overlays },
  { method: "POST", path: "/publications/:id/hotspots/detect", auth: "user", handler: detect_hotspots },
  { method: "GET", path: "/publications/:id/jobs/:jobId", auth: "user", handler: get_job },

  // Media library
  { method: "GET", path: "/workspaces/:ws/assets", auth: "user", handler: list_assets },
  { method: "POST", path: "/workspaces/:ws/assets", auth: "user", handler: create_asset },
  { method: "PATCH", path: "/assets/:id", auth: "user", handler: update_asset },
  { method: "DELETE", path: "/assets/:id", auth: "user", handler: delete_asset },

  // Products & feeds
  { method: "GET", path: "/workspaces/:ws/products", auth: "user", handler: search_products },
  { method: "GET", path: "/workspaces/:ws/products/facets", auth: "user", handler: get_product_facets },
  { method: "GET", path: "/products/:id", auth: "user", handler: get_product },
  { method: "GET", path: "/workspaces/:ws/feeds", auth: "user", handler: list_feeds },
  { method: "POST", path: "/workspaces/:ws/feeds", auth: "user", handler: create_feed },
  { method: "POST", path: "/feeds/preview", auth: "user", handler: preview_feed },
  { method: "GET", path: "/feeds/:id", auth: "user", handler: get_feed },
  { method: "PATCH", path: "/feeds/:id", auth: "user", handler: update_feed },
  { method: "DELETE", path: "/feeds/:id", auth: "user", handler: delete_feed },
  { method: "POST", path: "/feeds/:id/sync", auth: "user", handler: sync_feed },
  { method: "GET", path: "/feeds/:id/runs", auth: "user", handler: list_feed_runs },

  // Analytics
  { method: "GET", path: "/publications/:id/analytics", auth: "user", handler: get_publication_analytics },
  { method: "GET", path: "/publications/:id/report", auth: "user", handler: get_publication_report },
  { method: "GET", path: "/workspaces/:ws/analytics", auth: "user", handler: get_workspace_analytics },

  // Public viewer API (no login)
  { method: "GET", path: "/v/:ws/publications", auth: "public", handler: list_archive },
  { method: "GET", path: "/v/:ws/:slug/manifest", auth: "optional", handler: get_manifest },
  { method: "GET", path: "/v/:ws/:slug/pages", auth: "optional", handler: get_pages },
  { method: "POST", path: "/v/products/resolve", auth: "public", handler: resolve_products },
  { method: "GET", path: "/v/:ws/:slug/search", auth: "public", handler: search_catalog },
  { method: "POST", path: "/v/:ws/:slug/unlock", auth: "public", handler: unlock_catalog },
  { method: "POST", path: "/v/events", auth: "public", handler: track_events },

  // Checkout (reader) and Sales (studio + API keys for syncing orders elsewhere)
  { method: "POST", path: "/v/checkout/code", auth: "public", handler: request_checkout_code },
  { method: "POST", path: "/v/checkout/verify", auth: "public", handler: verify_checkout_code },
  { method: "POST", path: "/v/orders", auth: "public", handler: place_order },
  { method: "GET", path: "/workspaces/:ws/orders", auth: "user", handler: list_orders },
  { method: "GET", path: "/orders/:id", auth: "user", handler: get_order },
  { method: "PATCH", path: "/orders/:id", auth: "user", handler: update_order },

  // Files (local storage)
  { method: "GET", path: "/files/*key", auth: "public", handler: serve_file },
];
